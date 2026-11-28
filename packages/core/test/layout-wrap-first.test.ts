// Text wraps inside its piece before its line gives up a piece (md2ui
// `generator_wrap_first`, ADR-305; md2ui's `tests/text_wraps_first_tests.py`). Before a
// piece moves to a row of its own, the line asks whether it fits with its text wrapped
// down to its floor; where it does, the piece stays and the text wraps. The scene cases
// read the placed boxes: a `y` says which line a piece is on. The fake measurer draws
// text narrower than md2ui's fonts, so they are narrower (400, not 500) and the dish
// longer than md2ui's, or their lines would fit without wrapping first. A table is one
// whole piece (md2ui 786b46d): its columns keep the width their cells need on one line.
import { describe, expect, it } from "vitest";
import { GroupNode, type NodeType } from "../src/group/node.ts";
import { batchWidth } from "../src/layout/node-units.ts";
import { tableCellPaddingX, tableColGap } from "../src/layout/units.ts";
import { fits, floors, share, tableLineWidth } from "../src/layout/wrap-first.ts";
import { groupingIndex } from "../src/scene/scene.ts";
import { parseTheme } from "../src/theme/parse.ts";
import { paintMarkdown } from "./scene-kit.ts";

const AVATAR = "?md2ui.placeholder=avatar:AL&md2ui.max_width=32&md2ui.aspect_ratio=1:1";
const FULL_NAME = "Ana María Guadalupe Fernández de la Concepción Rodríguez";
const RECIPIENT =
  `- [ ![Ana](${AVATAR}) | __Ana López__ : ${FULL_NAME} : _BBVA • 1234 5678_ ` +
  "... “❯” ](agent:pick-recipient?id=12)";

function boxes(markdown: string, width: number) {
  const { scene, grouping } = paintMarkdown(markdown, "", width);
  const nodes = groupingIndex(grouping);
  return (content: string) => {
    const hits = scene.boxes.filter(
      (b) => b.content_id !== null && nodes.get(b.content_id)?.content === content,
    );
    expect(hits, content).toHaveLength(1);
    return hits[0] as (typeof hits)[number];
  };
}

const theme = parseTheme("");

/** md2ui's `_floor`: floors over leaves of known whole widths, every text at `textFloor`. */
function floorOf(full: Map<GroupNode, number>, textFloor: number) {
  return floors(
    (n) => full.get(n) as number,
    () => false,
    (n) => n.children,
    () => textFloor,
    theme,
  );
}

const leaf = (kind: NodeType): GroupNode => new GroupNode("x", kind);

describe("text wraps before its line gives up a piece", () => {
  it("wraps a long full name in its column and keeps the ❯ beside it", () => {
    const box = boxes(RECIPIENT, 400);
    const arrow = box("“❯”");
    const title = box("Ana López");
    const name = box(FULL_NAME);
    expect(arrow.y, "the ❯ stays on the first line").toBeLessThan(name.y);
    expect(Math.abs(arrow.y - title.y)).toBeLessThan(12);
    expect(arrow.x, "the ❯ sits right of the full name").toBeGreaterThan(name.x + name.width);
  });

  it("wraps a dish name beside its price rather than pushing the price below", () => {
    const dish = "A charred double smash burger with crisp fries";
    const box = boxes(`${dish} ... $14.50`, 320);
    const price = box("$14.50");
    const name = box(dish);
    expect(price.y, "the price keeps the line").toBe(name.y);
    expect(price.x).toBeGreaterThanOrEqual(name.x + name.width);
  });

  it("takes text down to its floor; a link, an emoji, an image keep their width", () => {
    const text = leaf("text");
    const link = leaf("link");
    const emoji = leaf("emoji");
    const image = leaf("image");
    const whole = [link, emoji, image];
    const full = new Map([
      [text, 300],
      [link, 120],
      [emoji, 20],
      [image, 32],
    ]);
    const floor = floorOf(full, 100);
    expect(floor(text)).toBe(100);
    for (const n of whole) expect(floor(n), n.type).toBe(full.get(n));
  });

  it("never floors a text wider than its own line", () => {
    const text = leaf("text");
    expect(floorOf(new Map([[text, 60]]), 100)(text)).toBe(60);
  });

  it("squeezes a row by its text alone, and leaves a row that fits", () => {
    const text = leaf("text");
    const link = leaf("link");
    const items = [text, link];
    const full = new Map([
      [text, 300],
      [link, 120],
    ]);
    const floor = floorOf(full, 100);
    const gap = batchWidth(items, [0, 0], theme);
    const [t, l] = share(items, [300, 120], floor, 300, theme) as [number, number];
    expect(l, "the link keeps its width").toBe(120);
    expect(Math.abs(t + l + gap - 300), "the row spans its line").toBeLessThan(1e-6);
    expect(t, "the text is never under its floor").toBeGreaterThanOrEqual(100);
    expect(share(items, [100, 50], floor, 300, theme)).toEqual([100, 50]);
  });

  it("never squeezes a flow given no floor", () => {
    expect(fits([leaf("text")], null, 1e9, theme)).toBe(false);
  });
});

const NOTE = "Every plan includes email support and a 30-day refund.";
const tableRow = (...rows: string[]): string => `[\n${rows.join("\n")}\n|||\n${NOTE}\n]\n`;
const SMALL = tableRow("| Plan | Price |", "|---|---|", "| Basic | $9 |", "| Pro | $29 |");
const WIDE = tableRow(
  "| Plan | Seats | Storage | Price |",
  "|---|---|---|---|",
  "| Basic | 1 seat | 10 GB | $9 a month |",
  "| Pro | 5 seats | 100 GB | $29 a month |",
);

describe("a table on a line is one piece", () => {
  it("takes a line of its own when it cannot share its line; with room, it shares", () => {
    let box = boxes(WIDE, 340);
    let [note, price] = [box(NOTE), box("$29 a month")];
    expect(note.y, "the text goes under the whole table").toBeGreaterThanOrEqual(
      price.y + price.height,
    );
    expect(price.width).toBeGreaterThanOrEqual(box("$9 a month").width - 1);
    box = boxes(WIDE, 900);
    [note, price] = [box(NOTE), box("$29 a month")];
    expect(note.x, "with room, the table sits beside the text").toBeGreaterThanOrEqual(
      price.x + price.width,
    );
  });

  it("sits beside its text at its full width when it fits", () => {
    const box = boxes(SMALL, 420);
    const [note, pro] = [box(NOTE), box("Pro")];
    expect(note.x, "the small table keeps its place beside the text").toBeGreaterThan(pro.x);
    expect(pro.width, "its cells keep their words").toBeGreaterThanOrEqual(20);
  });

  it("keeps its whole width as its floor", () => {
    const table = new GroupNode("", "group");
    table.table_group = true;
    table.children = [leaf("table_row")];
    const floor = floors(
      () => 300,
      () => true,
      (n) => n.children,
      () => 10,
      theme,
    );
    expect(floor(table), "a table never narrows to its widest cell").toBe(300);
  });

  it("is each column's widest one-line cell, with padding and gaps", () => {
    // Each cell's text is its one-line width.
    const row = (kind: NodeType, role: "header" | "body", ...ws: number[]): GroupNode => {
      const r = leaf(kind);
      r.children = ws.map((w) => {
        const cell = new GroupNode(String(w), "text");
        cell.table_role = role;
        return cell;
      });
      return r;
    };
    const table = new GroupNode("", "group");
    table.table_group = true;
    table.children = [row("table_header", "header", 40, 10), row("table_row", "body", 20, 70, 5)];
    const [head, body] = [tableCellPaddingX("header", theme), tableCellPaddingX("body", theme)];
    expect(tableLineWidth(table, (c) => Number(c.content), theme)).toBe(
      Math.max(40 + head, 20 + body) +
        Math.max(10 + head, 70 + body) +
        5 +
        body +
        2 * tableColGap(theme),
    );
  });
});
