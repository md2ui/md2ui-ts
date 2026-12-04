// Link and image constructs, and the card bodies they become (md2ui:
// grouper_types._BracketConstruct / _CardSpec). Where one starts and ends is the link
// scanner's (`link-scan.ts`).
import { LIST_MARKER_RE } from "./block-splits.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { lstrip, strip } from "./py/str.ts";

/**
 * md2ui: `_BracketConstruct`. A `[label](url)` / `![alt](url)` span, or a bracket group
 * (`groups.ts`); indices are UTF-16.
 */
export interface BracketConstruct {
  /** Index of the opening `[` (or of `!` for an image). */
  readonly start: number;
  /** Index just past the closing `)`. */
  readonly end: number;
  readonly is_image: boolean;
  /** Raw text between the brackets. */
  readonly inner: string;
  /** Raw text between the parens; null for a bracket group, which has no destination. */
  readonly url: string | null;
  /** The whole construct, verbatim. */
  readonly raw: string;
}

// md2ui: _ROW_LABEL_RE, a one-line link label that lays itself out: a spaced ` ... ` spring
// between two words. py: re.compile(r"\S \.\.\. \S")
const ROW_LABEL_RE = compile(String.raw`\S \.\.\. \S`);
// md2ui: _ESCAPED_MARK_RE. An escaped mark is text, as on any line. py: re.compile(r"\\.")
const ESCAPED_MARK_RE = compile(String.raw`\\.`);

/**
 * md2ui: `_BracketConstruct.is_group_link`. A link alone on its lines, or a list
 * item's whole content, whose label holds two lines, blank lines between them or not,
 * or one line that lays itself out: a card of those lines, not a pill. A one-line label without layout stays a pill,
 * an image's alt is metadata, and a link wrapped inside a sentence is prose.
 *
 * A one-line label lays itself out when it holds a spaced ` ... ` spring: a pill is only
 * as wide as its words, so a spring can only mean a row. A ` - ` alone never makes a row:
 * names carry one (`[Amazon - Echo Show 11](…)`).
 */
export function isGroupLink(kit: RegexKit, c: BracketConstruct, text: string): boolean {
  if (c.is_image) return false;
  let before = lstrip(text.slice(text.lastIndexOf("\n", c.start - 1) + 1, c.start));
  const marker = kit.re(LIST_MARKER_RE).match(before);
  if (marker !== null) before = before.slice(marker.end()); // an item's content is a line of its own
  const after = text.slice(c.end).split("\n", 1)[0] ?? "";
  const lines = c.inner.split("\n").filter((line) => strip(line) !== "").length;
  const row = lines === 1 && kit.re(ROW_LABEL_RE).test(kit.re(ESCAPED_MARK_RE).sub("", c.inner));
  return (lines >= 2 || row) && !strip(before) && !strip(after);
}

/** md2ui: `_CardSpec`. A block-content construct pulled out of the source. */
export interface CardSpec {
  readonly is_image: boolean;
  /** Null: a bracket group, which has no destination. */
  readonly url: string | null;
  /** The body Markdown, already normalised. */
  readonly inner: string;
  /** The original construct, for the restore fallback. */
  readonly raw: string;
  /** A bracket group's first heading level, if it holds one. */
  readonly level: number | null;
}
