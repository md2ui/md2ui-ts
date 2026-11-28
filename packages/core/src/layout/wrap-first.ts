// Text wraps inside its piece before its line gives up a piece (md2ui
// `generator_wrap_first`, ADR-305). A flowed line packs its pieces at their whole
// one-line widths, and where they do not fit the next piece moves to a row of its own.
// Before it moves, the line asks whether it would fit with every text in it wrapped
// down to its floor, the narrowest it still reads at: its length category's width,
// never under its widest word, never over its own line. Where it fits there, the piece
// stays and the text gives up the width. Only text gives way: a link, a chip, an emoji,
// an image, a drawn value, a control and a separator keep their whole width. Neither does
// a table: its cells keep the width they need on one line, so a table that does not fit
// beside its neighbours takes a line of its own (and where even that is too narrow, the
// theme's `Stacking cards` turns it into cards).
import type { ResolvedTheme } from "@md2ui/contracts";
import type { GroupNode, NodeType } from "../group/node.ts";
import { pyMax, pyMin, pySum } from "../group/py/math.ts";
import { strip } from "../group/py/str.ts";
import { batchWidth, unitPaddingX } from "./node-units.ts";
import { tableCellPaddingX, tableColGap } from "./units.ts";

/** The pieces that keep their whole width: none of them wraps. */
const WHOLE: readonly NodeType[] = Object.freeze<NodeType[]>([
  "link",
  "inline_code",
  "emoji",
  "image",
  "drawing_element",
  "datapoint",
  "spacer",
  "code_block",
]);

/** How narrow a piece of one line may be drawn. */
export type Floor = (item: GroupNode) => number;

/**
 * md2ui `table_line_width`: a table as one piece on a line: each column as wide as its
 * widest cell on ONE line (`lineWidth`), plus the cells' padding and the gaps between
 * columns. Its cells never wrap to make room, so this is both its width and its floor.
 */
export function tableLineWidth(table: GroupNode, lineWidth: Floor, theme: ResolvedTheme): number {
  const rows = table.children.filter((r) => r.type === "table_header" || r.type === "table_row");
  if (rows.length === 0) return 0;
  const cols = new Array<number>(rows.map((r) => r.children.length).reduce(pyMax)).fill(0);
  for (const r of rows) {
    r.children.forEach((cell, j) => {
      cols[j] = pyMax(
        cols[j] as number,
        lineWidth(cell) + tableCellPaddingX(cell.table_role, theme),
      );
    });
  }
  return pySum(cols) + (cols.length - 1) * tableColGap(theme);
}

/**
 * md2ui `floors`: the narrowest each piece of one line may be drawn before the line
 * gives up a piece, measured the way `lineWidth` measures its whole width: a piece that
 * `stacks` is as wide as its widest child, one that flows is its pieces (`piecesOf`)
 * side by side, and each adds its own padding. A text leaf goes down to `textFloor`;
 * anything in `WHOLE` keeps `lineWidth`. Memoised for the line, whose pieces are
 * measured again for every piece the flow tries.
 */
export function floors(
  lineWidth: Floor,
  stacks: (item: GroupNode) => boolean,
  piecesOf: (item: GroupNode) => readonly GroupNode[],
  textFloor: Floor,
  theme: ResolvedTheme,
): Floor {
  const memo = new Map<GroupNode, number>();
  const floor = (item: GroupNode): number => {
    const hit = memo.get(item);
    if (hit !== undefined) return hit;
    const full = lineWidth(item);
    let w: number;
    if (
      WHOLE.includes(item.type) ||
      item.separator_kind !== null ||
      item.datapoint_display ||
      item.table_group
    ) {
      w = full;
    } else if (item.children.length > 0) {
      const pad = unitPaddingX(item, theme);
      if (stacks(item)) {
        w = item.children.map(floor).reduce(pyMax) + pad;
      } else {
        const pieces = piecesOf(item);
        w = batchWidth(pieces, pieces.map(floor), theme) + pad;
      }
    } else if (strip(item.content)) {
      w = textFloor(item);
    } else {
      w = full;
    }
    w = pyMin(full, w);
    memo.set(item, w);
    return w;
  };
  return floor;
}

/** md2ui `fits`: whether `items` share one row once their text wraps down to its floors. */
export function fits(
  items: readonly GroupNode[],
  floor: Floor | null,
  available: number,
  theme: ResolvedTheme,
): boolean {
  if (floor === null) return false;
  return batchWidth(items, items.map(floor), theme) <= available;
}

/**
 * md2ui `share`: the widths a row of `items` is built at: `widths` when they fit, else
 * each piece at its floor plus a share of what is left, in proportion to the width its
 * text gave up. A piece that cannot wrap gave up nothing and keeps its width.
 */
export function share(
  items: readonly GroupNode[],
  widths: number[],
  floor: Floor | null,
  available: number,
  theme: ResolvedTheme,
): number[] {
  if (floor === null || batchWidth(items, widths, theme) <= available) return widths;
  const lows = items.map(floor);
  const room = available - batchWidth(items, lows, theme);
  const given = widths.map((w, k) => w - (lows[k] as number));
  const total = pySum(given) || 1;
  return lows.map((lo, k) => lo + (room * (given[k] as number)) / total);
}
