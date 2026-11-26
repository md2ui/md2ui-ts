// ` || ` cuts a line and always draws a vertical line there (md2ui 6c53c5b; md2ui's
// `tests/separator_display_tests.py`): `## Vertical Rule` `Draw` decides only whether a
// plain ` | ` draws one too. At a line's edge, escaped, or in a table row, it is text.
import type { DisplayEntry } from "@md2ui/contracts";
import { describe, expect, it } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";
import { paintMarkdown } from "./scene-kit.ts";

const texts = (md: string): string[] => {
  const leaves = (n: GroupNode): GroupNode[] =>
    n.children.length === 0 ? [n] : n.children.flatMap(leaves);
  return leaves(groupDocument(md)).map((n) => n.content);
};
const gaps = (md: string): string[] => {
  const walk = (n: GroupNode): string[] => [...n.separator_chars, ...n.children.flatMap(walk)];
  return walk(groupDocument(md));
};
const theme = (draw: boolean): string => `## Vertical Rule\nDraw: ${draw ? "yes" : "no"}\n`;
/** The vertical rules drawn for `md`: one per drawn separator. */
const rules = (md: string, draw = false): DisplayEntry[] =>
  (paintMarkdown(md, theme(draw), 600).painted.list.entries as DisplayEntry[]).filter(
    (e) => e.type === "line" && e.x0 === e.x1,
  );

describe("a ` || ` cut", () => {
  it("cuts the line and records a gap of its own", () => {
    expect(texts("Add to Cart || Wishlist")).toEqual(["Add to Cart", "Wishlist"]);
    const [gap, ...rest] = gaps("Add to Cart || Wishlist");
    expect(rest).toEqual([]);
    expect(["|", "-"]).not.toContain(gap);
  });

  it("draws its line whatever Draw says", () => {
    for (const draw of [false, true])
      expect(rules("Add to Cart || Wishlist", draw)).toHaveLength(1);
  });

  it("draws only at the double bar on a mixed line, unless Draw is on", () => {
    const md = "Mon | Tue || Wed | Thu";
    expect(texts(md)).toEqual(["Mon", "Tue", "Wed", "Thu"]);
    expect(rules(md)).toHaveLength(1);
    expect(rules(md, true)).toHaveLength(3);
  });

  it("is text at an edge of its line", () => {
    for (const md of ["|| Wishlist", "Add to Cart ||", "- || Wishlist"]) {
      const got = texts(md);
      expect(got, md).toHaveLength(1);
      expect(got[0], md).toContain("||");
      expect(rules(md), md).toEqual([]);
    }
  });

  it("is text when a pipe is escaped", () => {
    for (const md of ["A \\|\\| B", "A \\|| B", "A |\\| B"]) {
      expect(texts(md), md).toEqual(["A || B"]);
      expect(rules(md, true), md).toEqual([]);
    }
  });

  it("is an empty cell in a table row", () => {
    const md = "| a | b | c |\n|---|---|---|\n| x || z |\n";
    expect(texts(md)).toEqual(["a", "b", "c", "x", "", "z"]);
    expect(rules(md)).toEqual([]);
  });

  // md2ui heading_style_line_tests: a ` || ` on a `= ##` line cuts it like any cut.
  it("cuts a heading-style line, every piece at the level", () => {
    for (const [md, level] of [
      ["= ## A || B", 2],
      ["- # A || B", 1],
    ] as const) {
      const leaves = (n: GroupNode): GroupNode[] =>
        n.children.length === 0 ? [n] : n.children.flatMap(leaves);
      const got = leaves(groupDocument(md))
        .filter((n) => n.content)
        .map((n) => [n.content, n.atx_level]);
      expect(got, md).toEqual([
        ["A", level],
        ["B", level],
      ]);
    }
  });
});
