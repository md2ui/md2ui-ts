// A rule written among a list's items (md2ui bf1a6e4; md2ui's
// `tests/list_item_rules_tests.py`). Where it is written says what it means: indented,
// with the item going on right after it, a divider inside that item; at column 0 with
// indented lines after it, a line between two items whose lines open the next item's
// card, or, when that item is a bare marker (`-` alone, md2ui 28b1802), its text; between
// two items, after the list, or before a blank line, a break as before.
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

const MARKERS = ["-", "*", "+", "1.", "1)"];

it("a bare marker after a rule holds the indented lines as its text", () => {
  for (const rule of RULES) {
    for (const marker of MARKERS) {
      const first = /\d/.test(marker) ? "1. " : `${marker} `;
      const md = `${first}Orchard\n${rule}\n  4.91 Rating\n  873 Reviews\n${marker}\n`;
      expect(items(md), md).toEqual([["Orchard"], ["4.91 Rating", "873 Reviews"]]);
      expect(rulesOutsideItems(md), md).toBe(1);
    }
  }
});

it("the item opening is read for every item line, bare or padded, and only those", () => {
  const suffixes = ["", " ", "  ", "\t", " Pear", "\tPear", "  [ ] Pear"];
  for (const marker of MARKERS) {
    for (const suffix of suffixes) {
      const md = `- Orchard\n***\n  4.91\n${marker}${suffix}\n`;
      // The moved line opens the item, its own text after it; no blank text is cut.
      const own = suffix.includes("Pear") ? ["4.91", "Pear"] : ["4.91"];
      // Trimmed: an ordered item's `[ ]` leaves a space before its text, in md2ui too.
      const found = items(md).map((item) => item.map((text) => text.trim()));
      expect(found, md).toEqual([["Orchard"], own]);
    }
    for (const line of [`${marker}x`, `${marker}5`]) {
      // Not an item: the lines stay where written, and only the first item is a list item.
      expect(items(`- Orchard\n***\n  4.91\n${line}\n`), line).toEqual([["Orchard"]]);
    }
  }
});
