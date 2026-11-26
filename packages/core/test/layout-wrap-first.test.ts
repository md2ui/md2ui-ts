// Text wraps inside its piece before its line gives up a piece (md2ui
// `generator_wrap_first`, ADR-305; md2ui's `tests/text_wraps_first_tests.py`). Before a
// piece moves to a row of its own, the line asks whether it fits with its text wrapped
// down to its floor; where it does, the piece stays and the text wraps. The scene cases
// read the placed boxes: a `y` says which line a piece is on. The fake measurer draws
// text narrower than md2ui's fonts, so they are narrower (400, not 500) and the dish
// longer than md2ui's, or their lines would fit without wrapping first.
import { describe, expect, it } from "vitest";
import { GroupNode, type NodeType } from "../src/group/node.ts";
import { batchWidth } from "../src/layout/node-units.ts";
import { fits, floors, share } from "../src/layout/wrap-first.ts";
import { groupingIndex } from "../src/scene/scene.ts";
import { parseTheme } from "../src/theme/parse.ts";
import { paintMarkdown } from "./scene-kit.ts";

const AVATAR = "?md2ui.placeholder=avatar:AL&md2ui.max_width=32&md2ui.aspect_ratio=1:1";
const FULL_NAME = "Ana María Guadalupe Fernández de la Concepción Rodríguez";
const RECIPIENT =
  `- [ ![Ana](${AVATAR}) - __Ana López__ : ${FULL_NAME} : _BBVA • 1234 5678_ ` +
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
