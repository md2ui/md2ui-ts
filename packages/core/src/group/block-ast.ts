// The heading-level block structure of a document, a card body or a group body (md2ui:
// grouper_block_ast._build_block_ast and the passes it runs).
//
// Headings nest sections, each starting at its heading line; thematic breaks become
// leaves of their own kind. Multi-line text is left on the nodes for Phase 1's
// blank-line and newline splits to break up.
import {
  breakNodeType,
  PARTITION_TYPES,
  scopeItemDividers,
  stampColumnDivider,
} from "./block-splits.ts";
import { buildColumnRows, buildVerticalSprings } from "./column-rows.ts";
import { GroupNode, type NodeType } from "./node.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { lstrip, rstrip, strip } from "./py/str.ts";

/** md2ui: `MarkdownGrouper.HEADING_PATTERN`. */
// py: re.compile(r"^(#{1,6})\s")
export const HEADING_PATTERN = compile(String.raw`^(#{1,6})\s`);
// py: re.compile(r"(?:^|\s)\{#([^{}\s]+)\}\s*$")
export const HEADING_ID_PATTERN = compile(String.raw`(?:^|\s)\{#([^{}\s]+)\}\s*$`);
// py: re.compile(r"^([a-z0-9]+(?:-[a-z0-9]+)*)-([1-9][0-9]*)$")
const FIXED_STYLE_ID_PATTERN = compile("^([a-z0-9]+(?:-[a-z0-9]+)*)-([1-9][0-9]*)$");

/**
 * md2ui: `_segment_lines_with_hrs`. Ordered TEXT / BREAK children from
 * `lines[start:end]`: each run of non-break lines one TEXT node, and each break line a
 * leaf of its kind.
 */
function segmentLinesWithHrs(
  kit: RegexKit,
  lines: readonly string[],
  hrLines: ReadonlySet<number>,
  start: number,
  end: number,
): GroupNode[] {
  const out: GroupNode[] = [];
  const buf: string[] = [];

  const flush = (): void => {
    const text = strip(buf.join("\n"));
    if (text) out.push(new GroupNode(text, "text"));
    buf.length = 0;
  };

  for (let i = start; i < end; i += 1) {
    const line = lines[i] as string;
    const kind = hrLines.has(i) ? breakNodeType(kit, line) : null;
    if (kind !== null) {
      flush();
      const brk = new GroupNode(strip(line), kind);
      // `:::2`: the share the cell ABOVE this divider takes, read while the line exists.
      if (kind === "column_divider") stampColumnDivider(kit, brk, line);
      out.push(brk);
    } else {
      buf.push(line);
    }
  }
  flush();
  return out;
}

/**
 * md2ui: `_apply_section_stops`. Closes every heading section at its `***` and lifts
 * the tail out as the section's next siblings. A node closes its children's sections,
 * never its own, so a stop directly under a section is consumed one level up.
 */
function applySectionStops(node: GroupNode): void {
  const out: GroupNode[] = [];
  for (const child of node.children) {
    applySectionStops(child);
    out.push(child);
    if (!child.heading_group) continue;
    const i = child.children.findIndex((g) => g.type === "section_stop");
    if (i >= 0) {
      out.push(...child.children.slice(i + 1));
      child.children.splice(i); // drops the stop with the tail
    }
  }
  // A heading section leaves a stop of its own for the parent to consume.
  node.children = node.heading_group ? out : out.filter((c) => c.type !== "section_stop");
}

/**
 * md2ui: `_lift_trailing_content_breaks`. Moves a `___` that ends a heading section
 * out as its next sibling, so the break can separate that section from the next.
 */
function liftTrailingContentBreaks(node: GroupNode): void {
  for (const child of node.children) liftTrailingContentBreaks(child);
  const out: GroupNode[] = [];
  for (const child of node.children) {
    out.push(child);
    while (child.heading_group && child.children.at(-1)?.type === "content_break") {
      out.push(child.children.pop() as GroupNode);
    }
  }
  node.children = out;
}

/**
 * md2ui: `_row_start`. Where the section of the heading at `line` starts: at the
 * heading, unless the lines directly above it, with no blank line, hold a `:::` or
 * `...` partition. A partition says "what is above me and what is below me share one
 * box", so those lines are the heading's row (its cell 1 or its region above), and the
 * section starts with them. Any other break, a blank line or a heading bounds them; a
 * run straight out of the previous heading is that heading's body.
 *
 * md2ui keeps this one rule of the old heading peel (owner, 2026-11-25) and files it
 * as a finding: it may change again.
 */
function rowStart(
  kit: RegexKit,
  lines: readonly string[],
  breaks: ReadonlySet<number>,
  headings: ReadonlySet<number>,
  line: number,
): number {
  let start = line;
  let j = line - 1;
  let partition = false;
  while (j >= 0 && strip(lines[j] as string) && !headings.has(j)) {
    const kind = breaks.has(j) ? breakNodeType(kit, lines[j] as string) : null;
    if (kind !== null && !PARTITION_TYPES.includes(kind)) break;
    partition ||= kind !== null;
    start = j;
    j -= 1;
  }
  if (!partition || (j >= 0 && headings.has(j))) return line;
  return start;
}

/**
 * md2ui: `_build_block_ast`. A heading-level tree for `text`, a document, a card body
 * or a group body.
 *
 * `group` says `text` is a bracket group's body: a group holding a heading is that
 * heading's card, so the heading's section starts at the group's first line, and what
 * is written above the heading draws above its title (in its row, when a `:::` divides
 * it).
 *
 * `groupLevel` reads a line that is a bracket group holding a heading (its sentinel) as
 * that heading's level: the group is the heading's section, so it closes the sections
 * a heading of its level would, and its section ends with it, so what follows stays in
 * the section around.
 */
export function buildBlockAst(
  kit: RegexKit,
  text: string,
  groupLevel: (line: string) => number | null,
  group = false,
): GroupNode {
  const root = new GroupNode("", "root");
  if (!strip(text)) return root;

  const lines = scopeItemDividers(kit, text.split("\n"));

  // Headings and break lines. Every break cuts the document the same way; what it
  // leaves behind is decided by re-testing the line. A newline does not group: no line
  // is glued to the next, and nothing written above a heading is drawn in its section
  // (a group is written with brackets, where a heading's section starts at the group's
  // first line). A group holding a heading stands as a heading with no text.
  const headings: [line: number, level: number, text: string | null][] = [];
  const hrLines = new Set<number>();
  lines.forEach((line, i) => {
    if (breakNodeType(kit, line) !== null) {
      hrLines.add(i);
      return;
    }
    const m = kit.re(HEADING_PATTERN).match(line);
    if (m !== null) {
      headings.push([i, m.text(1).length, line]);
      return;
    }
    const level = groupLevel(strip(line));
    if (level) headings.push([i, level, null]);
  });

  if (headings.length === 0) {
    if (hrLines.size > 0) {
      root.children = segmentLinesWithHrs(kit, lines, hrLines, 0, lines.length);
      // No section for a `***` to close, and no heading for a `:::` to lift out of.
      applySectionStops(root);
      buildColumnRows(kit, root);
      buildVerticalSprings(root);
    } else {
      root.content = strip(lines.join("\n"));
    }
    return root;
  }

  const headingLines = new Set(headings.map(([ln]) => ln));
  const starts = headings.map(([ln]) => rowStart(kit, lines, hrLines, headingLines, ln));
  if (group && headings[0]?.[2] !== null) starts[0] = 0;

  // The preamble before the first heading.
  root.children.push(...segmentLinesWithHrs(kit, lines, hrLines, 0, starts[0] as number));

  const stack: [GroupNode, number][] = [[root, 0]];
  headings.forEach(([lineNum, level, headingText], idx) => {
    // The body ends where the next section starts.
    const contentEnd = starts[idx + 1] ?? lines.length;
    for (let top = stack.at(-1); stack.length > 1 && (top?.[1] ?? 0) >= level; top = stack.at(-1)) {
      stack.pop();
    }
    const parent = (stack.at(-1) as [GroupNode, number])[0];
    if (headingText === null) {
      // A group that is a heading's section: it and what follows it go to the section
      // around.
      parent.children.push(
        ...segmentLinesWithHrs(kit, lines, hrLines, starts[idx] as number, contentEnd),
      );
      return;
    }

    const section = new GroupNode("", "group");
    section.heading_group = true;
    section.heading_level = level;

    // A row's cells written above the heading (`rowStart`).
    section.children.push(
      ...segmentLinesWithHrs(kit, lines, hrLines, starts[idx] as number, lineNum),
    );

    let visible = lstrip(headingText, "# ");
    let headingId: string | null = null;
    let fixedStyleKey: string | null = null;
    const attr = kit.re(HEADING_ID_PATTERN).search(visible);
    if (attr !== null) {
      headingId = attr.text(1);
      visible = rstrip(visible.slice(0, attr.start()));
      const style = kit.re(FIXED_STYLE_ID_PATTERN).fullmatch(headingId);
      if (style !== null) fixedStyleKey = style.text(1);
    }
    section.heading_id = headingId;
    section.fixed_style_key = fixedStyleKey;
    section.children.push(new GroupNode(visible, `heading${level}` as NodeType));

    // The body, breaks in source position.
    section.children.push(...segmentLinesWithHrs(kit, lines, hrLines, lineNum + 1, contentEnd));

    parent.children.push(section);
    stack.push([section, level]);
  });

  applySectionStops(root);
  // After the stops, so a `:::` lifts through sections that are already final.
  buildColumnRows(kit, root);
  // After the rows, so a spring inside a `:::` cell partitions that cell.
  buildVerticalSprings(root);
  // Last, so it sees whatever shape the row build left behind.
  liftTrailingContentBreaks(root);
  return root;
}
