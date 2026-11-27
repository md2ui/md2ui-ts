// The stop, `;;;` (md2ui fa338bd; md2ui's `tests/stop_tests.py`). `;;;` alone on its
// line takes every job `___` had: an invisible break that stays in the tree and ends
// the run it sits in (tiles, sections, rows), lifted out of a section whose last line
// it is through every level that ends there, and ending a `|||` row and its run. It no
// longer closes a row while the run goes on: rows that grid are each bracketed. `___`
// is CommonMark's thematic break again, the rule `---` draws.
import { describe, expect, it } from "vitest";
import { breakNodeType } from "../src/group/block-splits.ts";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";
import { RegexKit } from "../src/group/py/re.ts";
import { splitColonColumns } from "../src/group/separator-splits.ts";

const kit = new RegexKit();
const types = (n: GroupNode | undefined): string[] => n?.children.map((c) => c.type) ?? [];
/** Each same-kind run of 2+ children, as their indices. */
const runs = (node: GroupNode | undefined): number[][] =>
  [...(node?.repeated_children?.values() ?? [])]
    .filter((run) => run.length > 1)
    .map((run) => run.map((m) => node?.children.indexOf(m) ?? -1));
const tile = (value: string): string => `[\n_Steps_\n\n___${value}___\n]\n`;

describe("the spellings", () => {
  it("three semicolons are the stop", () => {
    for (const line of [";;;", "; ; ;", "  ;;;;", ";;;  "]) {
      expect(breakNodeType(kit, line), line).toBe("content_break");
    }
    for (const line of [";;", "a;;;", ";;; b"]) expect(breakNodeType(kit, line), line).toBeNull();
  });

  it("three underscores draw a line, as `---` does", () => {
    for (const line of ["___", "_ _ _", "____", "  ___"]) {
      expect(breakNodeType(kit, line), line).toBe("horizontal_rule");
    }
    expect(types(groupDocument("x\n\n___\n\ny\n"))).toEqual(["text", "horizontal_rule", "text"]);
  });

  it("a `___` between two sections cuts nothing; a `;;;` does", () => {
    expect(runs(groupDocument("## A\nx\n___\n## B\ny\n"))).toEqual([[0, 1]]);
    expect(runs(groupDocument("## A\nx\n;;;\n## B\ny\n"))).toEqual([]);
  });

  it("inside a ` : ` stack, a `;;;` piece is the stop and a `___` piece a rule", () => {
    expect(splitColonColumns(kit, "A : ;;; : B", [])?.map(([kind]) => kind)).toEqual([
      "segment",
      "content_break",
      "segment",
    ]);
    expect(splitColonColumns(kit, "A : ___ : B", [])?.map(([kind]) => kind)).toEqual([
      "segment",
      "horizontal_rule",
      "segment",
    ]);
  });
});

describe("a stop", () => {
  it("between tiles ends their run and stays in the tree", () => {
    const root = groupDocument(`${tile("1000")}\n;;;\n\n${tile("800")}`);
    expect(types(root)).toEqual(["group", "content_break", "group"]);
    expect(root.children[1]?.content).toBe(";;;");
    expect(runs(root)).toEqual([]);
  });

  it("between plain blocks ends their run", () => {
    const root = groupDocument("Alpha\n\n;;;\n\nBravo\n");
    expect(types(root)).toEqual(["text", "content_break", "text"]);
    expect(runs(root)).toEqual([]);
  });

  it("ending a section leaves it", () => {
    const root = groupDocument("## A\none\n\n;;;\n## B\ntwo\n");
    expect(types(root)).toEqual(["group", "content_break", "group"]);
    expect(root.children.map((c) => c.heading_group)).toEqual([true, false, true]);
    expect(runs(root)).toEqual([]);
  });

  it("trailing, climbs every level that ends there", () => {
    const root = groupDocument("# One\n## A\none\n\n;;;\n# Two\n## A\none\n");
    expect(types(root)).toEqual(["group", "content_break", "group"]);
  });

  it("in the middle of a section cuts without climbing", () => {
    const top = groupDocument("# Top\n### Card 1\nx\n### Card 2\ny\n\n;;;\n\nfooter\n").children[0];
    expect(types(top?.children.at(-1))).toEqual(["heading3", "text", "content_break", "text"]);
    expect(runs(top)).toEqual([]);
  });

  it("after a row ends the row and the run", () => {
    const root = groupDocument("A\n|||\nB\n;;;\nA\n|||\nB\n");
    expect(root.children.map((c) => c.column_row_group)).toEqual([true, false, true]);
    expect(root.children[1]?.type).toBe("content_break");
    expect(runs(root)).toEqual([]);
  });

  it("puts the line after it under the row", () => {
    const section = groupDocument(
      "## Everything you crave\nDelivered in minutes.\n|||\n" +
        "[Find restaurants](/x)\n;;;\nFree delivery on your first order.\n",
    ).children[0];
    expect(section?.children.map((c) => [c.type, c.column_row_group])).toEqual([
      ["group", true],
      ["content_break", false],
      ["text", false],
    ]);
  });
});

it("bracketed rows, one after another, grid", () => {
  const row = (src: string, name: string): string =>
    `[\n![](${src}.jpg)\n|||\n**Artist ${name}**\n\n12M listeners\n]\n`;
  const section = groupDocument(`## Artists\n${row("a", "A")}${row("b", "B")}`).children[0];
  const rows = (section?.children ?? [])
    .map((c, i) => (c.column_row_group ? i : -1))
    .filter((i) => i >= 0);
  expect(rows).toHaveLength(2);
  expect(runs(section)).toEqual([rows]);
});
