// Keeping a bento mosaic during a window drag (md2ui `tests/resize_keep_mosaic_tests.py`,
// plan F6). While a drag is under way, a bento run whose division count d holds rebuilds
// the shape (spans and nesting) its last search chose and builds only those cells; the
// window lays out again without keeping once the drag settles, so a settled layout is the
// search's. On md2ui's synthetic 8-cell run with the stand-in measurer.
import { expect, test } from "vitest";
import { autoLayout } from "../src/layout/auto.ts";
import { generate } from "../src/layout/generate.ts";
import { MosaicMemory } from "../src/layout/mosaics.ts";
import type { LayoutNode } from "../src/layout/node.ts";
import { parseTheme } from "../src/theme/parse.ts";
import expected from "./layout-bento.expected.json" with { type: "json" };
import { type Dict, prepare } from "./layout-standin.ts";

const themeOf = (root: string) =>
  parseTheme(`# T\n\n## Background styles and Spacing\n\n### Root\n${root}\n`);
const BENTO = themeOf("Layout: Bento");
const AUTO = themeOf("Layout: Auto");

const DOC = (expected.bento as Record<string, { doc: Dict }>)["two-level-8"]?.doc as Dict;
const { input, measurer } = prepare(DOC);

// d = 5 at 1300 and 1280 px, and the search picks a different mosaic at each; 1140 is d = 4.
// 1279 is the next `Layout: Auto` band down, still d = 5.
const WIDE = 1300;
const NEAR = 1280;
const OTHER_D = 1140;
const BAND_BELOW = 1279;

/** A layout's nesting, bento marks and ratios, its width left out: comparable across widths. */
function mosaic(node: LayoutNode): string {
  const own = node.type === "layout" ? "" : `${node.type}${node.bento ? "*" : ""}[${node.ratios}]`;
  return `${own}(${node.children.map(mosaic).join(" ")})`;
}

const fresh = (width: number, theme = BENTO, tiles = false): LayoutNode =>
  generate(input, width, theme, measurer, tiles);

/** A generate that leaves its mosaics in `memory`, keeping them when `keep`. */
const remembered = (memory: MosaicMemory, width: number, keep: boolean, theme = BENTO) =>
  generate(input, width, theme, measurer, theme === AUTO, { memory, keep });

test("the fixture: the search chooses different mosaics at 1300 and 1280 px, and at 1279", () => {
  expect(mosaic(fresh(WIDE))).not.toBe(mosaic(fresh(NEAR)));
  expect(mosaic(fresh(WIDE, AUTO, true))).not.toBe(mosaic(fresh(BAND_BELOW, AUTO, true)));
});

test("a drag keeps the mosaic while d holds, and says so", () => {
  const memory = new MosaicMemory();
  remembered(memory, WIDE, false);
  expect(mosaic(remembered(memory, NEAR, true))).toBe(mosaic(fresh(WIDE)));
  expect(memory.kept).toBe(true);
  remembered(memory, NEAR, false);
  expect(memory.kept).toBe(false);
});

test("without keeping, every width is the full search", () => {
  const memory = new MosaicMemory();
  remembered(memory, WIDE, false);
  expect(remembered(memory, NEAR, false)).toEqual(fresh(NEAR));
  expect(memory.kept).toBe(false);
});

test("a drag across a change of d searches", () => {
  const memory = new MosaicMemory();
  remembered(memory, WIDE, false);
  expect(remembered(memory, OTHER_D, true)).toEqual(fresh(OTHER_D));
  expect(memory.kept).toBe(false);
});

test("a kept mosaic rebuilt at the width it was chosen at is the search's layout", () => {
  const memory = new MosaicMemory();
  const searched = remembered(memory, NEAR, false);
  expect(remembered(memory, NEAR, true)).toEqual(searched);
  expect(memory.kept).toBe(true);
});

test("a change of the bento state drops the kept mosaics", () => {
  const memory = new MosaicMemory();
  remembered(memory, WIDE, false, AUTO);
  // `Layout: Auto` stacking for one layout, then tiling again.
  generate(input, WIDE, AUTO, measurer, false, { memory, keep: true });
  expect(remembered(memory, NEAR, true, AUTO)).toEqual(fresh(NEAR, AUTO, true));
  expect(memory.kept).toBe(false);
  // `Stack sections` turned off.
  remembered(memory, WIDE, false);
  const unstacked = themeOf("Layout: Bento\nStack sections: no");
  expect(remembered(memory, NEAR, true, unstacked)).toEqual(fresh(NEAR, unstacked));
  expect(memory.kept).toBe(false);
});

test("Layout: Auto decides a new band on full searches, with nothing kept", () => {
  const memory = new MosaicMemory();
  const auto = autoLayout(input, AUTO, measurer);
  const deciding: boolean[] = [];
  const choose = (width: number) =>
    auto.choose(width, (tiles, decides) => {
      deciding.push(decides);
      // As a window builds: keeping, except where a band is being decided.
      const layout = generate(input, width, AUTO, measurer, tiles, { memory, keep: !decides });
      // The tiled page leaves less empty, so it wins.
      return { layout, scene: { width, height: tiles ? 1 : 2, boxes: [] } };
    }).layout;
  choose(WIDE);
  // The band is decided: this layout tiles, keeping, and leaves its mosaic.
  choose(WIDE);
  expect(deciding).toEqual([true, true, false]);
  expect(choose(BAND_BELOW)).toEqual(fresh(BAND_BELOW, AUTO, true));
  expect(deciding).toEqual([true, true, false, true, true]);
});

test("the settle is the full search, and the next drag keeps the settled mosaic", () => {
  const memory = new MosaicMemory();
  remembered(memory, WIDE, false);
  for (const width of [1295, 1290, 1285]) remembered(memory, width, true);
  const settled = remembered(memory, NEAR, false);
  expect(settled).toEqual(fresh(NEAR));
  expect(mosaic(remembered(memory, 1275, true))).toBe(mosaic(settled));
  expect(memory.kept).toBe(true);
});

test("a kept span narrower than its cell's minimum searches again", () => {
  // At 1300 the first cell takes one division of five. Its body then asks for more
  // than any span short of the full width holds.
  let squeezed = false;
  const squeezing = {
    ...measurer,
    leafMinWidth: (...args: Parameters<typeof measurer.leafMinWidth>) =>
      squeezed && args[0].content === "cell body 0" ? 1e6 : measurer.leafMinWidth(...args),
  };
  const memory = new MosaicMemory();
  const at = (width: number, keep: boolean) =>
    generate(input, width, BENTO, squeezing, false, { memory, keep });
  at(WIDE, false);
  squeezed = true;
  const got = at(NEAR, true);
  expect(memory.kept).toBe(false);
  expect(got).toEqual(generate(input, NEAR, BENTO, squeezing));
  expect(mosaic(got)).not.toBe(mosaic(fresh(WIDE)));
});
