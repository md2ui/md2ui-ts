// The text before any tree exists (md2ui: MarkdownGrouper.preprocess and the
// construct rewriting it runs): code blocks taken out, comments and zero-width
// characters removed, inline spacers marked, escaped controls hidden, link and image
// constructs normalised (block ones planted as card sentinels), hard breaks joined
// and the early escapes resolved.
import { HEADING_PATTERN } from "./block-ast.ts";
import {
  BLOCKQUOTE_LINE_RE,
  breakNodeType,
  finishLines,
  flatLabel,
  IMAGE_RE,
  LIST_MARKER_RE,
} from "./block-splits.ts";
import { type CodeBlockSpec, extractCodeBlocks } from "./code-blocks.ts";
import { type BracketConstruct, type CardSpec, isGroupLink } from "./constructs.ts";
import { protectEscapedTaskControls } from "./drawing-elements.ts";
import { EARLY_ESCAPES, escapesOutsideCode } from "./escapes.ts";
import { headingLevel, scanBracketConstructs } from "./groups.ts";
import { type LinkSource, linkSource } from "./link-scan.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { dedent, strip } from "./py/str.ts";
import { protectEscapedSliders, SLIDER_RE } from "./sliders.ts";
import { markInlineSpacers } from "./spacers.ts";

/** The preprocessed text, and what it set aside: card bodies and code, by sentinel id. */
export interface Preprocessed {
  readonly text: string;
  readonly cards: CardSpec[];
  readonly code: CodeBlockSpec[];
}

// How many levels of CARDS may nest; past it a construct degrades to its label text.
// md2ui: _MAX_CARD_DEPTH
const MAX_CARD_DEPTH = 2;
// A block-content construct is swapped for this token while the document's block
// structure is built, so its own headings stay invisible to the document's.
// md2ui: _CARD_SENTINEL_FMT
const cardSentinel = (cid: number): string => `⟦md2ui-card-${cid}⟧`;
// md2ui: MarkdownGrouper.HTML_COMMENT_RE
// py: re.compile(r"<!--.*?-->", re.DOTALL)
export const HTML_COMMENT_RE = compile("<!--.*?-->", { s: true });
// CommonMark backslash escapes, less the ones resolved late (grouper_escapes).
// md2ui: MarkdownGrouper.BACKSLASH_ESCAPE_RE
// py: escapes_outside_code(EARLY_ESCAPES): a code span matches whole, to be kept
const BACKSLASH_ESCAPE_RE = escapesOutsideCode(EARLY_ESCAPES);
// md2ui: MarkdownGrouper.ZERO_WIDTH_RE
// py: re.compile("[\u200b\u200c\ufeff]")  # not U+200D, a joiner
const ZERO_WIDTH_RE = compile("[\u200b\u200c\ufeff]");
// The linked control spelling `[[X]](/url)`: a token, not a nested construct.
// py: re.fullmatch(r"\[[ xX]\]", inner)
const CONTROL_LABEL = compile(String.raw`\[[ xX]\]`);

/**
 * md2ui: `_construct_is_inline_only`. True when a link/image label holds nothing but
 * inline content; anything block-level needs a sub-document of its own.
 */
function constructIsInlineOnly(kit: RegexKit, inner: string): boolean {
  // A label that is one picture (`[![alt](src)](url)`) is a picture that is tapped, not
  // a card: it stays on its line, and the image split, which reads the line after its
  // springs and separators, takes the link too.
  if (
    kit.re(CONTROL_LABEL).fullmatch(inner) !== null ||
    kit.re(SLIDER_RE).fullmatch(inner) !== null ||
    kit.re(IMAGE_RE).fullmatch(inner) !== null
  )
    return true;
  if (inner.includes("[")) return false; // a nested link or image
  // Every other block form is line-level, so a one-line label cannot be one.
  if (!inner.includes("\n")) return true;
  for (const line of inner.split("\n")) {
    const stripped = strip(line);
    if (!stripped) continue;
    if (
      kit.re(HEADING_PATTERN).match(stripped) !== null ||
      kit.re(LIST_MARKER_RE).match(stripped) !== null ||
      kit.re(BLOCKQUOTE_LINE_RE).match(line) !== null ||
      breakNodeType(kit, line) !== null ||
      stripped.includes("|")
    ) {
      return false;
    }
  }
  return true;
}

/**
 * md2ui: `preprocess` (the `_extract_cards` branch). Code taken out, comments and
 * zero-width characters removed, inline spacers marked, escaped controls hidden,
 * link/image constructs normalised, then hard breaks joined and early escapes resolved.
 */
export function preprocess(kit: RegexKit, source: string): Preprocessed {
  // Code is opaque: protect it before removing comments, which code may contain.
  const [withoutCode, code] = extractCodeBlocks(kit, source);
  const cards: CardSpec[] = [];
  let text = kit.re(HTML_COMMENT_RE).sub("", withoutCode);
  text = kit.re(ZERO_WIDTH_RE).sub("", text);
  // A spacer (ADR-203) or ` || ` inside a line becomes one separator character.
  text = markInlineSpacers(kit, text);
  text = protectEscapedSliders(kit, protectEscapedTaskControls(kit, text));
  // Before the escape pass, so the scanner still sees "\[" as escaped.
  text = rewriteConstructs(kit, cards, linkSource(text), 0, false, false, 0);
  // Before the escape pass, which would make an escaped backslash look like a break.
  return { text: finishLines(kit, text, HEADING_PATTERN, BACKSLASH_ESCAPE_RE), cards, code };
}

/**
 * md2ui: `_rewrite_constructs`. Every construct normalised: a bracket group is
 * always a card sentinel; an inline label spread over lines is flattened onto one, a
 * block label (or a lone link's two lines) becomes a card sentinel, and a construct its
 * own kind already encloses (or one past the card depth) degrades to its label text, or
 * disappears if it is an image. `groupsOpen` is how many bracket groups hold the text: a
 * group may not nest past `groups.ts`' `MAX_GROUP_DEPTH`.
 *
 * A discarded label, and a card's body its dedent leaves as it stands, is scanned with
 * the tables of the text it was cut from (`LinkSource`), so a nest of labels or groups
 * costs O(its constructs), not a scan of each level.
 */
function rewriteConstructs(
  kit: RegexKit,
  cards: CardSpec[],
  source: LinkSource,
  depth: number,
  inLink: boolean,
  inImage: boolean,
  groupsOpen: number,
): string {
  const { text, tables, base } = source;
  const constructs = scanBracketConstructs(kit, source, groupsOpen);
  if (constructs.length === 0) return text;

  const out: string[] = [];
  let prev = 0;
  for (const c of constructs) {
    if (c.url === null) {
      // A group is always a card, and always on a line of its own: after `][` the next
      // one starts on the line the last one closed on.
      out.push(text.slice(prev, c.start) || (prev > 0 ? "\n" : ""));
      prev = c.end;
      out.push(plantCard(kit, cards, c, source, depth, inLink, inImage, groupsOpen));
      continue;
    }
    out.push(text.slice(prev, c.start));
    prev = c.end;

    const sameKind = c.is_image ? inImage : inLink;
    const block = !constructIsInlineOnly(kit, c.inner) || isGroupLink(kit, c, text);

    if ((sameKind && block) || (block && depth >= MAX_CARD_DEPTH)) {
      // Prohibited or too deep: keep a link's visible label, drop an image.
      if (!c.is_image) {
        // The label starts just past the link's "[".
        const label = { text: c.inner, tables, base: base + c.start + 1 };
        out.push(rewriteConstructs(kit, cards, label, depth, inLink, inImage, groupsOpen));
      }
      continue;
    }
    if (block) {
      out.push(plantCard(kit, cards, c, source, depth, inLink, inImage, groupsOpen));
      continue;
    }
    if (text.slice(c.start, c.end).includes("\n")) {
      out.push(`${c.is_image ? "!" : ""}[${flatLabel(c.inner)}](${c.url})`);
    } else {
      out.push(text.slice(c.start, c.end));
    }
  }
  out.push(text.slice(prev));
  return out.join("");
}

/**
 * md2ui: `_plant_card`. Stashes a block-content construct and returns its sentinel.
 * The body is dedented (a card inside a list item carries the item's indent) and
 * normalised like the document, with this construct's kind added to the enclosing set.
 * A group (no URL) is neither a link nor an image and takes no card depth, only a level
 * of group depth. `source` is the text that holds `c`: a body its dedent leaves as it
 * stands is scanned with its tables, not matched again.
 */
function plantCard(
  kit: RegexKit,
  cards: CardSpec[],
  c: BracketConstruct,
  source: LinkSource,
  depth: number,
  inLink: boolean,
  inImage: boolean,
  groupsOpen: number,
): string {
  const link = c.url !== null;
  const body = dedent(kit, c.inner);
  // Where the body starts in the tables' text: past a link's "[", or past a group's "["
  // line; a group's "]" opens the line after the body.
  const at = link ? c.start + (c.is_image ? 2 : 1) : c.end - 1 - c.inner.length;
  let inner = rewriteConstructs(
    kit,
    cards,
    body === c.inner
      ? { text: body, tables: source.tables, base: source.base + at }
      : linkSource(body),
    link ? depth + 1 : depth,
    inLink || (link && !c.is_image),
    inImage || c.is_image,
    link ? groupsOpen : groupsOpen + 1,
  );
  inner = finishLines(kit, inner, HEADING_PATTERN, BACKSLASH_ESCAPE_RE);
  const cid = cards.length;
  const level = link ? null : headingLevel(kit, inner);
  cards.push({ is_image: c.is_image, url: c.url, inner, raw: c.raw, level });
  return cardSentinel(cid);
}
