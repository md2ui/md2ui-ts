// How one source line's pieces flow (md2ui: pipeline/grouper_line_flow.py). Two per-line
// marks are read the same way, consumed from the whole line at Phase 2.16 and applied by
// its id once the line is in pieces: the end-of-line valign, and the level and `{#id}` of
// a heading-style line (`= ## x`, `- # x`).
import { HEADING_ID_PATTERN } from "./block-ast.ts";
import { markRowPieces, rowFlows } from "./column-rows.ts";
import { editContent } from "./content-edits.ts";
import { clearFalseGlue } from "./glue.ts";
import { type GroupNode, HEADING_TYPE_RE } from "./node.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { rstrip, strip } from "./py/str.ts";

/** A line's authored vertical alignment, as `line_valign` carries it. */
type LineValign = "top" | "center" | "baseline" | "bottom";

// md2ui: _LINE_VALIGN
const LINE_VALIGN: Readonly<Record<string, LineValign>> = Object.freeze({
  "@tp": "top",
  "@ct": "center",
  "@bs": "baseline",
  "@bm": "bottom",
});
// The token stands alone at the end of the line; `\@ct` keeps its backslash here,
// which is what declines it.
// py: re.compile(r"(?<!\S)(@tp|@ct|@bs|@bm)[ \t]*$")
const LINE_VALIGN_RE = compile(String.raw`(?<!\S)(@tp|@ct|@bs|@bm)[ \t]*$`);

/**
 * md2ui: `consume_line_valigns`. Strips every end-of-line valign token and returns
 * the value by `source_line_id`, the identity that outlives the line's splits.
 */
export function consumeLineValigns(kit: RegexKit, node: GroupNode): Map<number, LineValign> {
  const found = new Map<number, LineValign>();
  const walk = (kit: RegexKit, n: GroupNode): void => {
    if (n.content) {
      const m = kit.re(LINE_VALIGN_RE).search(n.content);
      if (m !== null) {
        n.content = rstrip(n.content.slice(0, m.start()));
        const value = LINE_VALIGN[m.text(1)];
        if (n.source_line_id !== null && value !== undefined) found.set(n.source_line_id, value);
      }
    }
    for (const child of n.children) walk(kit, child);
  };
  walk(kit, node);
  return found;
}

// md2ui: _ATX_PREFIX_RE. An ATX heading marker at the start of a line that is not a
// section opener: a heading written inside another block (`- # Title`, `> # Title`),
// which the block parse keeps as the block's text, or a heading-style line (`= # Title`,
// in any block), which opens no section.
// py: re.compile(r"^(?:= )?(#{1,6}) (?=.)")
const ATX_PREFIX_RE = compile("^(?:= )?(#{1,6}) (?=.)");
/** The leaves whose text is literal: an ATX marker in them is code, not a heading. */
const CODE_TYPES: readonly string[] = Object.freeze(["code_block", "inline_code"]);

/**
 * md2ui: `HeadingStyleLines`. The heading-style lines of one document, by
 * `source_line_id`: each one's level, and the `{#id}` of those that wrote one.
 */
export interface HeadingStyleLines {
  readonly levels: Map<number, number>;
  readonly anchors: Map<number, string>;
}

/**
 * md2ui: `consume_heading_style_prefixes` (Phase 2.16). Strips the ATX marker of every
 * heading-style line, and its trailing `{#id}`, recording both against the line, as the
 * valign tokens are: nothing has cut, read or peeled the line yet, so every later pass
 * sees the line the author meant (`= ## [Go](/x)` is a link and peels to a button, as
 * under `## `). A leaf with no line id takes the level itself. The `{#id}` is the line's
 * jump target, read as a section opener's is (`block-ast.ts`); the line opens no section,
 * so a `{#name-N}` id styles nothing, and an id with no text before it is left as
 * written. Code is literal, and `\# x` still carries its backslash here, so it is text
 * that starts with a hash.
 */
export function consumeHeadingStylePrefixes(kit: RegexKit, node: GroupNode): HeadingStyleLines {
  const found: HeadingStyleLines = { levels: new Map(), anchors: new Map() };
  const walk = (n: GroupNode): void => {
    const match =
      n.content && n.children.length === 0 && !CODE_TYPES.includes(n.type)
        ? kit.re(ATX_PREFIX_RE).match(n.content)
        : null;
    if (match !== null) {
      n.content = n.content.slice(match.end());
      if (n.source_line_id === null) {
        n.atx_level = match.text(1).length;
        return;
      }
      found.levels.set(n.source_line_id, match.text(1).length);
      const attr = kit.re(HEADING_ID_PATTERN).search(n.content);
      if (attr !== null && strip(n.content.slice(0, attr.start()))) {
        found.anchors.set(n.source_line_id, attr.text(1));
        n.content = rstrip(n.content.slice(0, attr.start()));
      }
    }
    for (const child of n.children) walk(child);
  };
  walk(node);
  return found;
}

/**
 * md2ui: `stamp_heading_lines` (Phase 6.18). Gives each leaf child of `node` its line's
 * heading level, and the line's `{#id}` to the first of them as its `heading_id`: popped,
 * so one leaf carries it, an anchor and never a section. Code opts out of the level, as on
 * a `## ` line, and so does a display's key: under `## ` it is drawn in the display's own
 * label style. A piece that only a cut left starting with a marker (the middle region of
 * `... ## Title ...`) is no heading-style line, but its marker is still read here, so the
 * region keeps the level.
 */
export function stampHeadingLines(kit: RegexKit, node: GroupNode, lines: HeadingStyleLines): void {
  for (const child of node.children) {
    if (child.children.length > 0) continue;
    const line = child.source_line_id;
    const anchor = line === null ? undefined : lines.anchors.get(line);
    if (line !== null && anchor !== undefined) {
      child.heading_id = anchor;
      lines.anchors.delete(line);
    }
    if (CODE_TYPES.includes(child.type)) continue;
    const level = line === null ? undefined : lines.levels.get(line);
    if (level !== undefined) {
      if (!(child.type === "key" && node.datapoint_display)) child.atx_level = level;
      continue;
    }
    const match = child.content ? kit.re(ATX_PREFIX_RE).match(child.content) : null;
    if (match !== null) {
      child.atx_level = match.text(1).length;
      editContent(child, [[0, match.end(), ""]]);
    }
  }
}

// md2ui: _NO_FLOW_CONTAINER_TYPES. A pair stacks its value; an image card stacks its body.
const NO_FLOW_CONTAINER_TYPES: readonly string[] = Object.freeze(["key-value", "image_card"]);

/**
 * md2ui: `line_stacks`. Whether a node STACKS its children rather than laying them
 * along the line: a titled heading section, a pair, an image card, a date chip, a
 * colon column. An empty heading marker is a grouping device and never vetoes flow.
 */
function lineStacks(kit: RegexKit, node: GroupNode): boolean {
  const titledSection = node.children.some((c) => kit.re(HEADING_TYPE_RE).match(c.type) !== null);
  return (
    (node.heading_group && kit.re(HEADING_TYPE_RE).match(node.type) === null && titledSection) ||
    NO_FLOW_CONTAINER_TYPES.includes(node.type) ||
    node.datapoint_display === "date_chip" ||
    node.column_split_group
  );
}

/**
 * md2ui: `_derive_line_split_groups` (Phase 6.1). Post-order: a container whose 2+
 * content children are the pieces of ONE source line flows them (`line_split_group`),
 * unless it stacks or they are all containers; its effective line id is stored back.
 * Glue is cleared where the line flows, and the line's authored valign applied.
 */
export function deriveLineSplitGroups(
  kit: RegexKit,
  node: GroupNode,
  valigns: ReadonlyMap<number, LineValign>,
): number | null {
  if (node.children.length === 0) return node.source_line_id;
  if (node.column_row_group && rowFlows(node)) markRowPieces(node);
  const childIds = node.children.map((c) => deriveLineSplitGroups(kit, c, valigns));
  const real = childIds.filter((id): id is number => id !== null);
  const shared = real.length > 0 && new Set(real).size === 1 ? (real[0] as number) : null;
  const kids = node.children;
  // A colon column or a spring region is a piece of this line, not a card in a run.
  const allContainers =
    kids.every((c) => c.children.length > 0) &&
    !kids.some((c) => c.column_split_group || c.authored_align);
  node.source_line_id = shared;
  const sameLine = shared !== null && real.length >= 2;
  const stacks = lineStacks(kit, node);
  node.line_split_group = sameLine && !stacks && !allContainers;
  clearFalseGlue(kit, node, sameLine && !stacks);
  const valign = shared === null ? undefined : valigns.get(shared);
  if (sameLine && !stacks && valign !== undefined) node.line_valign = valign;
  return shared;
}
