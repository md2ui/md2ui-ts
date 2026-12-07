// Bracket groups: `[` and `]`, each alone on its line, hold one group (md2ui:
// pipeline/grouper_groups.py).
//
// A newline groups nothing. What an author wants drawn as one unit (a card, a label
// over its value, a picture with its text) is written between a `[` line and a `]`
// line, and blank lines inside never split it. `][` closes one group and opens the
// next. A group that ends in `](url)` instead of `]` is the same group with a
// destination, the multi-line link card the link scanner finds. Both go down one path:
// the group is planted as a card sentinel with no URL and its body grouped as a little
// document of its own.
//
// - Matching is a stack over lines, column 0 only (an indented `[` is text, so no
//   group sits inside a list item), after code is taken out. `]` closes the nearest
//   open `[`; a `](` line closes it as a link card. An unmatched `[` or `]` is text.
// - A group holding a heading is that heading's card: lines written above the heading
//   inside the group draw above its title, in its section.
// - A group holding content is a card (`glued_content_group`). A group of groups is
//   not: it takes no padding and no style, but stays a node, so it bounds its runs. A
//   group holding one line is that line.
// - Groups do not count toward the card depth limit; they have a limit of their own,
//   `MAX_GROUP_DEPTH`. A `[` line that would open a group deeper is text, and so is
//   the `]` that closes it.

import { appendAll, prependAll } from "../utils/arrays.ts";
import { HEADING_PATTERN } from "./block-ast.ts";
import type { BracketConstruct } from "./constructs.ts";
import type { IdMint } from "./ids.ts";
import { type LinkSource, scanLinks } from "./link-scan.ts";
import type { GroupNode } from "./node.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { lstrip } from "./py/str.ts";

// py: re.compile(r"\[[ \t]*")
const OPEN_RE = compile(String.raw`\[[ \t]*`);
// py: re.compile(r"\][ \t]*")
const CLOSE_RE = compile(String.raw`\][ \t]*`);
// py: re.compile(r"\]\[[ \t]*")
const NEXT_RE = compile(String.raw`\]\[[ \t]*`);
// md2ui: _LINK_CLOSE
const LINK_CLOSE = "](";
// How many levels of groups may nest, counted from the document, through any link card
// between them. The deepest real document nests 2; every level costs the grouper a few
// frames (the card expander builds a group's subtree by recursion), and a Worker's stack
// is small: 276 levels exhausted WebKit's, 494 Chromium's. Past it a `[` line and the
// `]` that closes it are written text, so the document always groups.
//
// An accepted cost, not a defect (md2ui's owner, 2026-12-06): each level still walks the
// body it holds, so grouping a document nested to the cap costs at most about 3x grouping
// the same text flat (here 173 ms against 63 ms on md2ui's 25 KB probe of 64 groups
// holding link cards). It is a multiplier on size, not a ceiling, and only nesting past
// the 2 levels real documents use pays it.
// md2ui: _MAX_GROUP_DEPTH
const MAX_GROUP_DEPTH = 64;

/**
 * md2ui: `group_marks`. Whether `line` closes a group and whether it opens one: `]`,
 * `[`, `][`, or neither. A `](url)` line closes, as a link card (its own scanner reads
 * it), and opens nothing.
 */
export function groupMarks(kit: RegexKit, line: string): [closes: boolean, opens: boolean] {
  if (kit.re(NEXT_RE).fullmatch(line) !== null) return [true, true];
  if (kit.re(CLOSE_RE).fullmatch(line) !== null || line.startsWith(LINK_CLOSE)) {
    return [true, false];
  }
  return [false, kit.re(OPEN_RE).fullmatch(line) !== null];
}

/**
 * md2ui: `scan_groups`. The top-level bracket groups of `text`. md2ui also returns the
 * offsets of unmatched marks, which only its `check` reads.
 *
 * `depth` is how many groups already hold `text`. A `[` that would open group
 * `MAX_GROUP_DEPTH + 1` is text, and so is everything it would match: its `]` and the
 * brackets between. They are matched on a stack of their own, above the groups', as they
 * would be without the limit.
 *
 * `links` are the link and image constructs the character scanner found, in document
 * order: the lines inside one are its label, never a group's marks at this level (a
 * group inside a label is found when the label is rewritten). A group's `url` is null:
 * it has no destination. One pass over the lines, the links walked alongside.
 */
export function scanGroups(
  kit: RegexKit,
  text: string,
  links: readonly BracketConstruct[],
  depth: number,
): BracketConstruct[] {
  const groups: BracketConstruct[] = [];
  // Where each open group's `[` is, and where its body starts.
  const stack: [opened: number, body: number][] = [];
  // How many `[` past the limit are open, above the stack.
  let tooDeep = 0;
  let pos = 0;
  let k = 0;
  for (const line of text.split("\n")) {
    const start = pos;
    const end = pos + line.length;
    pos = end + 1;
    while (k < links.length && (links[k] as BracketConstruct).end <= start) k += 1;
    const link = links[k];
    // A link's label, or the line it opens or closes on.
    if (link !== undefined && link.start < end && start < link.end) continue;
    const [closes, opens] = groupMarks(kit, line);
    if (closes && tooDeep > 0) {
      tooDeep -= 1;
    } else if (closes && stack.length > 0) {
      const [opened, body] = stack.pop() as [number, number];
      // A `](` line the scanner did not take as a link closes its `[` all the same,
      // and makes nothing of it.
      if (stack.length === 0 && !line.startsWith(LINK_CLOSE)) {
        groups.push({
          start: opened,
          end: start + 1, // just past this line's "]"
          is_image: false,
          inner: text.slice(body, start),
          url: null,
          raw: text.slice(opened, start + 1),
        });
      }
    }
    if (opens) {
      if (tooDeep > 0 || depth + stack.length >= MAX_GROUP_DEPTH) tooDeep += 1;
      else stack.push([end - lstrip(line, "]").length, end + 1]);
    }
  }
  return groups;
}

/**
 * md2ui: `_scan_bracket_constructs`. Every TOP-LEVEL construct in `source.text`: the
 * bracket groups (`groups.ts`) and the link and image constructs outside them, in
 * document order. Both lists come sorted and the groups do not overlap, so one merge
 * walk drops the links inside a group and interleaves the rest. `groupsOpen` groups
 * already hold the text.
 */
export function scanBracketConstructs(
  kit: RegexKit,
  source: LinkSource,
  groupsOpen: number,
): BracketConstruct[] {
  const links = scanLinks(kit, source);
  const groups = scanGroups(kit, source.text, links, groupsOpen);
  if (groups.length === 0) return links;
  const out: BracketConstruct[] = [];
  let g = 0;
  for (const link of links) {
    while (g < groups.length && (groups[g] as BracketConstruct).end <= link.start) {
      out.push(groups[g] as BracketConstruct);
      g += 1;
    }
    const group = groups[g];
    if (group === undefined || !(group.start < link.start && link.start < group.end)) {
      out.push(link);
    }
  }
  appendAll(out, groups.slice(g));
  return out;
}

/**
 * md2ui: `heading_level`. The rank of the highest-ranking heading (fewest `#`) in a
 * group's `body`, its nested groups already sentinels, or null: the level of the section
 * or sections the group is, among its siblings outside.
 */
export function headingLevel(kit: RegexKit, body: string): number | null {
  let top: number | null = null;
  for (const line of body.split("\n")) {
    const m = kit.re(HEADING_PATTERN).match(line);
    if (m !== null) top = Math.min(top ?? 6, m.text(1).length);
  }
  return top;
}

/**
 * md2ui: `mark_group`. Gives a group's built body the meaning a group has. A group is
 * owned by its highest-ranking heading: with one at that rank, the group is that
 * heading's section card (lines above the heading join it, deeper headings nest in it);
 * with several, none owns it: they are sibling sections, each its heading's card, that
 * may run by kind, bounded by the brackets. A line between two belongs to the one
 * before, as on a page, unless a `<<<` closed it. A group of other content is a card.
 *
 * Runs on the card's direct children while each nested group is still its sentinel
 * line, the one moment "a group of groups" can be read off them: `isGroup` says whether
 * a child's content is a group's sentinel.
 */
export function markGroup(card: GroupNode, isGroup: (line: string) => boolean, ids: IdMint): void {
  // What stands above a section and in none (the group's first lines, or the lines
  // after a `<<<` closed the section before) opens it.
  const kept: GroupNode[] = [];
  let loose: GroupNode[] = [];
  for (const child of card.children) {
    if (!child.heading_group) {
      loose.push(child);
      continue;
    }
    prependAll(child.children, loose);
    loose = [];
    kept.push(child);
  }
  card.children = [...kept, ...loose];
  let kids = card.children;
  let holder = card;
  const only = kids[0];
  if (kids.length === 1 && only?.heading_group) {
    // The group is that section: its lines are the card's members, unless it holds
    // sections of its own, which are members of nothing.
    holder = only;
    kids = only.children;
    if (kids.some((c) => c.heading_group)) return;
  }
  if (kids.length < 2 || kids.some((c) => isGroup(c.content))) return;
  // Every line inside is a member, a list's items too: one card, not a card holding a
  // list card.
  const gid = ids.nextGlued();
  holder.glued_content_id = gid;
  holder.glue_root = true;
  for (const child of kids) child.glued_content_id = gid;
}
