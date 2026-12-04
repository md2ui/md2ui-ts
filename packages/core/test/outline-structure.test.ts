// The accessibility outline's structure (`OutlineItem` open/close): tables, lists and
// choice groups come from the grouper's tree, wrap the items they hold, and nothing else.
import type { GroupingNode, OutlineItem, Rect } from "@md2ui/contracts";
import { describe, expect, it } from "vitest";
import { groupMarkdown } from "../src/group/grouper.ts";
import { RegexKit } from "../src/group/py/re.ts";
import { paintGrouping, paintMarkdown } from "./scene-kit.ts";

const outlineOf = (markdown: string, width = 640): readonly OutlineItem[] =>
  paintMarkdown(markdown, "", width).painted.outline;

/** One short string per item: its role, and the group, text, name or ordinal that tells it apart. */
function shape(items: readonly OutlineItem[]): string[] {
  return items.map((i) => {
    switch (i.role) {
      case "open":
        return i.name === "" ? `open:${i.group}` : `open:${i.group}[${i.name}]`;
      case "close":
        return "close";
      case "target":
        return `target:${i.name}`;
      case "copy":
        return "copy";
      case "heading":
        return `heading${i.level}:${i.text}`;
      default:
        return `${i.role}:${i.text}`;
    }
  });
}

const opens = (items: readonly OutlineItem[]) =>
  items.filter((i): i is Extract<OutlineItem, { role: "open" }> => i.role === "open");

const within = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x - 0.01 &&
  inner.y >= outer.y - 0.01 &&
  inner.x + inner.width <= outer.x + outer.width + 0.01 &&
  inner.y + inner.height <= outer.y + outer.height + 0.01;

const option = (label: string, value: string, choice = "size") =>
  `[${label}](agent:${choice}?v=${value}&md2ui.choice=${choice})`;

describe("table structure", () => {
  it("opens a table of rows, header cells as columnheader and body cells as cell", () => {
    const items = outlineOf("| Plan | Price |\n|---|---|\n| Basic | $5 |\n| Pro | $12 |\n");
    expect(shape(items)).toEqual([
      "open:table",
      "open:row",
      "open:columnheader",
      "text:Plan",
      "close",
      "open:columnheader",
      "text:Price",
      "close",
      "close",
      "open:row",
      "open:cell",
      "text:Basic",
      "close",
      "open:cell",
      "text:$5",
      "close",
      "close",
      "open:row",
      "open:cell",
      "text:Pro",
      "close",
      "open:cell",
      "text:$12",
      "close",
      "close",
      "close",
    ]);
    expect(opens(items).filter((o) => o.group === "row")).toHaveLength(3);
  });

  it("opens and closes an empty cell, which has a box", () => {
    const items = outlineOf("| A | B | C |\n|---|---|---|\n| 1 | | 3 |\n");
    expect(shape(items).slice(-11, -2)).toEqual([
      "open:row",
      "open:cell",
      "text:1",
      "close",
      "open:cell",
      "close",
      "open:cell",
      "text:3",
      "close",
    ]);
    expect(opens(items).filter((o) => o.group === "cell")).toHaveLength(3);
  });
});

describe("list structure", () => {
  it("opens one list of listitems for a bullet list", () => {
    expect(shape(outlineOf("- one\n- two\n- three\n"))).toEqual([
      "open:list",
      "open:listitem",
      "text:one",
      "close",
      "open:listitem",
      "text:two",
      "close",
      "open:listitem",
      "text:three",
      "close",
      "close",
    ]);
  });

  it("keeps an ordered list one list: a marker box has no node and closes nothing", () => {
    expect(shape(outlineOf("1. A\n2. B\n"))).toEqual([
      "open:list",
      "open:listitem",
      "text:A",
      "close",
      "open:listitem",
      "text:B",
      "close",
      "close",
    ]);
  });

  it("holds a task's checkbox target, named by its label, in its listitem", () => {
    expect(shape(outlineOf("- [x] done\n- [ ] todo\n"))).toEqual([
      "open:list",
      "open:listitem",
      "target:done",
      "close",
      "open:listitem",
      "target:todo",
      "close",
      "close",
    ]);
  });

  // The grouper flattens an indented list: structure follows its tree, not the indent.
  it("gives an indented Markdown list as one list of three items, as the grouper's tree does", () => {
    const tree = groupMarkdown("- a\n  - b\n- c\n", new RegexKit());
    const kinds = tree.children.flatMap((g) => (g.type === "group" ? g.children : [g]));
    expect(kinds.map((n) => n.type)).toEqual(["list_item", "list_item", "list_item"]);
    expect(shape(outlineOf("- a\n  - b\n- c\n"))).toEqual([
      "open:list",
      "open:listitem",
      "text:a",
      "close",
      "open:listitem",
      "text:b",
      "close",
      "open:listitem",
      "text:c",
      "close",
      "close",
    ]);
  });

  it("nests a list inside an item when the tree does", () => {
    const kit = new RegexKit();
    const outer = groupMarkdown("- a\n- c\n", kit);
    const inner = (groupMarkdown("- b1\n- b2\n", kit).children[0] as GroupingNode).children;
    const group = outer.children[0] as GroupingNode;
    const first = group.children[0] as GroupingNode;
    // `a` becomes an item with no content of its own, holding its label and a list (the
    // layout places an item's children only then); the outline nests as the tree does.
    const label: GroupingNode = { ...first, type: "text", node_id: "label-a" };
    const nested: GroupingNode = { ...first, content: "", children: [label, ...inner] };
    const tree: GroupingNode = {
      ...outer,
      children: [{ ...group, children: [nested, group.children[1] as GroupingNode] }],
    };
    expect(shape(paintGrouping(tree, "", 640).painted.outline)).toEqual([
      "open:list",
      "open:listitem",
      "text:a",
      "open:list",
      "open:listitem",
      "text:b1",
      "close",
      "open:listitem",
      "text:b2",
      "close",
      "close",
      "close",
      "open:listitem",
      "text:c",
      "close",
      "close",
    ]);
  });
});

describe("choice groups", () => {
  const SIZES = `_Size_\n${option("S", "s")} | *${option("M", "m")}* | *${option("L", "l")}*\n`;

  it("opens a radiogroup named by the text before it, which is not listed itself", () => {
    const items = outlineOf(SIZES);
    expect(shape(items)).toEqual([
      "open:radiogroup[Size]",
      "target:S",
      "target:M",
      "target:L",
      "close",
    ]);
    expect(shape(items)).not.toContain("text:Size");
  });

  it("names a radiogroup with no text before it by nothing", () => {
    const items = outlineOf(`${option("S", "s")} | ${option("M", "m")}\n`);
    expect(shape(items)).toEqual(["open:radiogroup", "target:S", "target:M", "close"]);
  });

  it("opens no radiogroup for a lone option", () => {
    expect(shape(outlineOf(`_Size_\n${option("S", "s")}\n`))).toEqual(["text:Size", "target:S"]);
  });

  it("opens no radiogroup for options split across table rows, and keeps the table", () => {
    const items = outlineOf(`| Size |\n|---|\n| ${option("S", "s")} |\n| ${option("M", "m")} |\n`);
    const sh = shape(items);
    expect(sh).not.toContain("open:radiogroup");
    expect(sh.filter((s) => s === "open:table")).toHaveLength(1);
    expect(sh.filter((s) => s === "open:row")).toHaveLength(3);
    expect(sh.filter((s) => s.startsWith("target:"))).toEqual(["target:S", "target:M"]);
  });
});

const MIXED = `# Title

A paragraph of words.

- one
- two

| Plan | Price |
|---|---|
| Basic | $5 |

_Size_
${option("S", "s")} | ${option("M", "m")}

\`\`\`python
print("hi")
\`\`\`
`;

describe("structure only wraps", () => {
  const items = outlineOf(MIXED);
  const leaves = (list: readonly OutlineItem[]) =>
    list.filter((i) => i.role !== "open" && i.role !== "close");

  it("balances, never goes below zero, and ends at zero", () => {
    let depth = 0;
    for (const i of items) {
      if (i.role === "open") depth++;
      if (i.role === "close") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
    expect(opens(items).map((o) => o.group)).toEqual(
      expect.arrayContaining(["table", "list", "radiogroup"]),
    );
  });

  it("has unique keys", () => {
    const keys = opens(items).map((o) => o.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("opens each structure over bounds holding the boxes inside it", () => {
    const stack: Extract<OutlineItem, { role: "open" }>[] = [];
    for (const i of items) {
      if (i.role === "open") {
        expect(i.bounds.width).toBeGreaterThan(0);
        expect(i.bounds.height).toBeGreaterThan(0);
        stack.push(i);
      } else if (i.role === "close") stack.pop();
      else if (i.role === "heading" || i.role === "text" || i.role === "image") {
        for (const open of stack) expect(within(i.bounds, open.bounds)).toBe(true);
      }
    }
  });

  it("leaves the same items in the same order once open and close are removed", () => {
    expect(shape(leaves(items))).toEqual([
      "heading1:Title",
      "text:A paragraph of words.",
      "text:one",
      "text:two",
      "text:Plan",
      "text:Price",
      "text:Basic",
      "text:$5",
      "target:S",
      "target:M",
      'text:print("hi")',
      "copy",
    ]);
    expect(shape(leaves(items))).not.toContain("text:Size");
  });
});

describe("keys come from content", () => {
  const TABLE = "| Plan | Price |\n|---|---|\n| Basic | $5 |\n";
  const LIST = "- one\n- two\n";
  const keysOf = (markdown: string) => opens(outlineOf(markdown)).map((o) => `${o.group}:${o.key}`);

  it("keeps a table's and a list's keys when a paragraph is inserted before them", () => {
    for (const block of [TABLE, LIST]) {
      const before = keysOf(`Intro.\n\n${block}`);
      expect(before.length).toBeGreaterThan(0);
      expect(keysOf(`Intro.\n\nA new paragraph.\n\n${block}`)).toEqual(before);
    }
  });
});
