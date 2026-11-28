// A rule written among a list's items (md2ui bf1a6e4; md2ui's
// `tests/list_item_rules_tests.py`). Where it is written says what it means: indented,
// with the item going on right after it, a divider inside that item; at column 0 with
// indented lines after it, a line between two items whose lines open the next item's
// card; between two items, after the list, or before a blank line, a break as before.
import { expect, it } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const RULES = ["---", "___", "***"];
const ITEMS = [
  ["- ", "- "],
  ["1. ", "2. "],
  ["- [ ] ", "- [x] "],
] as const;
const ITEM_TYPES = new Set(["list_item", "ordered_item", "task_open", "task_done"]);

/** Each list item's texts, and `rule` where a rule sits inside it. */
function items(md: string): string[][] {
  const texts = (n: GroupNode): string[] => {
    const out = n.children.flatMap((c) => {
      if (c.type === "horizontal_rule") return ["rule"];
      if (c.children.length > 0) return texts(c);
      return c.type === "drawing_element" ? [] : [c.content];
    });
    return out.length > 0 ? out : [n.content];
  };
  const walk = (n: GroupNode): string[][] =>
    n.children.flatMap((c) => (ITEM_TYPES.has(c.type) ? [texts(c)] : walk(c)));
  return walk(groupDocument(md));
}

/** The rules within two levels of the root: none of them inside an item. */
function rulesOutsideItems(md: string): number {
  const count = (n: GroupNode, depth: number): number =>
    n.children.reduce(
      (sum, c) => sum + (depth < 2 && c.type === "horizontal_rule" ? 1 : 0) + count(c, depth + 1),
      0,
    );
  return count(groupDocument(md), 0);
}

it("an indented rule divides its item, in every list and with every spelling", () => {
  for (const rule of RULES) {
    for (const [first, second] of ITEMS) {
      const md = `${first}Orchard End\n  873 Reviews\n  ${rule}\n  4.91 Rating\n${second}Second item\n`;
      expect(items(md), md).toEqual([
        ["Orchard End", "873 Reviews", "rule", "4.91 Rating"],
        ["Second item"],
      ]);
    }
  }
});

it("a rule at column 0 sits between items; the lines after it open the next", () => {
  for (const rule of RULES) {
    for (const [first, second] of ITEMS) {
      const md = `${first}Orchard End\n  873 Reviews\n${rule}\n  4.91 Rating\n${second}Second item\n`;
      expect(items(md), md).toEqual([
        ["Orchard End", "873 Reviews"],
        ["4.91 Rating", "Second item"],
      ]);
      expect(rulesOutsideItems(md), md).toBe(1);
    }
  }
});

it("a rule between items, after a list or before a blank line is a break", () => {
  for (const md of [
    "- Alpha\n---\n- Bravo\n", // between two items
    "- Alpha\n  Bravo\n\n---\n\nAfter the list\n", // after the list
    "- Alpha\n  ---\n\n  Bravo\n- Charlie\n", // a blank line after it
    "- Alpha\n  ---\n- Bravo\n", // a new item right after it
  ]) {
    expect(
      items(md).some((item) => item.includes("rule")),
      md,
    ).toBe(false);
    expect(rulesOutsideItems(md), md).toBe(1);
  }
});

it("a column-0 rule before a bare marker leaves the lines where written", () => {
  // md2ui raises here (its `_open_next_item` asserts every item has an opening).
  const md = "- Orchard End\n***\n  4.91 Rating\n-\n";
  expect(() => groupDocument(md)).not.toThrow();
});
