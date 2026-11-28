// A cut beside a spacer at a line's edge goes with the spacer (md2ui 596dee9; md2ui's
// `tests/spacer_tests.py` `test_a_cut_beside_an_edge_spacer_goes_with_it`). The ` | `
// or ` || ` left at the edge a `+++` came off has a piece on one side only, so it
// separates nothing: the line reads as the same line written without it.
import { expect, test } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const walk = (node: GroupNode): GroupNode[] => [node, ...node.children.flatMap(walk)];

test("a cut beside an edge spacer goes with it", () => {
  for (const [text, lead, trail] of [
    ["+++++ +++++ | Bravo\n", "+++++ +++++", null],
    ["+++ || Bravo\n", "+++", null],
    ["Bravo | ++++\n", null, "++++"],
    ["+++ | Bravo | +++\n", "+++", "+++"],
  ] as const) {
    const lines = walk(groupDocument(text)).filter((n) => n.content.includes("Bravo"));
    expect(
      lines.map((n) => n.content),
      text,
    ).toEqual(["Bravo"]);
    expect([lines[0]?.spacer_lead, lines[0]?.spacer_trail], text).toEqual([lead, trail]);
  }
});

test("a cut in the middle is still a cut, and an escaped one is text", () => {
  const middle = walk(groupDocument("Alpha | +++ | Bravo\n"));
  expect(
    middle.filter((n) => n.content === "Alpha" || n.content === "Bravo").map((n) => n.content),
  ).toEqual(["Alpha", "Bravo"]);
  const escaped = walk(groupDocument("+++ \\| Bravo\n"));
  expect(escaped.some((n) => n.content.includes("|"))).toBe(true);
});
