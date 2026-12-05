// Bracket groups and the end of glue (md2ui's
// `tests/bracket_groups_tests.py`). A newline no longer groups: each line is its own
// block, and a list, a quote and a table stay one block each. What an author wants drawn
// as one unit is written between a `[` line and a `]` line, each alone in column 0;
// blank lines inside never split it, and `][` closes one and opens the next. A group is
// owned by its highest-ranking heading.
import { describe, expect, it } from "vitest";
import { collapseGroups } from "../src/group/glue.ts";
import { groupDocument, groupMarkdown } from "../src/group/grouper.ts";
import { scanBracketConstructs, scanGroups } from "../src/group/groups.ts";
import { linkSource } from "../src/group/link-scan.ts";
import { GroupNode } from "../src/group/node.ts";
import { RegexKit } from "../src/group/py/re.ts";

const kit = new RegexKit();
const walk = (n: GroupNode): GroupNode[] => [n, ...n.children.flatMap(walk)];
const leaves = (md: string): string[] =>
  walk(groupDocument(md))
    .filter((n) => n.children.length === 0)
    .map((n) => n.content);
/** Each same-kind run of 2+ children, as their indices. */
const runs = (node: GroupNode): number[][] =>
  [...(node.repeated_children?.values() ?? [])]
    .filter((run) => run.length > 1)
    .map((run) => run.map((m) => node.children.indexOf(m)));
const kid = (node: GroupNode | undefined, i: number): GroupNode => {
  const child = node?.children[i];
  if (child === undefined) throw new Error(`no child ${i}`);
  return child;
};

const TILES = "[\n_Steps_\n\n___1000___\n][\n_Distance_\n\n___1 KM___\n]\n";

describe("a newline", () => {
  it("does not group; a list and a quote are one block each", () => {
    const root = groupDocument("_Steps_\n___1000___\n\n- one\n- two\n\n> a\n> b\n");
    expect(root.children.slice(0, 2).map((c) => [c.type, c.glued_content_group])).toEqual([
      ["text", false],
      ["text", false],
    ]);
    expect(kid(root, 2).children.map((c) => c.type)).toEqual(["list_item", "list_item"]);
    expect(kid(root, 2).glued_content_group, "a list is one block").toBe(true);
    expect(root.children).toHaveLength(4);
    expect(walk(kid(root, 3)).filter((n) => n.type === "blockquote")).toHaveLength(1);
  });

  it("still groups a list item's own lines", () => {
    const item = kid(kid(groupDocument("- **Title**\n  sub line\n- other\n"), 0), 0);
    expect(item.type).toBe("list_item");
    expect(item.children.map((c) => c.content)).toEqual(["**Title**", "sub line"]);
  });
});

describe("bracketed tiles", () => {
  it("are cards in one run", () => {
    const root = groupDocument(TILES);
    expect(root.children.map((c) => c.glued_content_group)).toEqual([true, true]);
    expect(root.children.map((c) => c.children.length)).toEqual([2, 2]);
    expect(runs(root)).toEqual([[0, 1]]);
  });

  it("are one tree whichever form closes and opens them", () => {
    const tree = groupMarkdown(TILES);
    expect(groupMarkdown(TILES.replace("][", "]\n["))).toEqual(tree);
    expect(groupMarkdown(TILES.replace("][", "]\n\n["))).toEqual(tree);
  });
});

describe("a group", () => {
  it("is never split by a blank line inside", () => {
    const card = kid(groupDocument("[\n### Basic\n$9 a month\n\nEverything to start.\n]\n"), 0);
    expect(card.heading_group).toBe(true);
    expect(card.children.slice(1).map((c) => c.content)).toEqual([
      "$9 a month",
      "Everything to start.",
    ]);
  });

  it("holds a `---` as a member", () => {
    const card = kid(groupDocument("[\nTitle\n\n---\n\nbody\n]\n"), 0);
    expect(card.glued_content_group).toBe(true);
    expect(card.children.map((c) => c.type)).toEqual(["text", "horizontal_rule", "text"]);
  });

  it("holding a heading is its section, closing what a heading of its level would", () => {
    const root = groupDocument(
      "## Plans\n[\n![Pro](pro.jpg)\n\n### Pro\n$29\n][\n![Team](team.jpg)\n\n" +
        "### Team\n$49\n]\n\n[Compare plans](/compare)\n\n" +
        "## One\ntext\n\n[\n![i](a.jpg)\n\n## Two\nbody\n]\n",
    );
    expect(root.children).toHaveLength(3);
    const [plans, one, two] = root.children as [GroupNode, GroupNode, GroupNode];
    expect(kid(plans, 1).children.map((c) => c.type)).toEqual(["image", "heading3", "text"]);
    expect(plans.children.at(-1)?.type, "the footer stays in ## Plans").toBe("link");
    expect(runs(plans)).toEqual([[1, 2]]);
    expect(one.heading_group && two.heading_group, "## Two is ## One's sibling").toBe(true);
    expect(kid(two, 0).type).toBe("image");
  });

  // A group belongs to its highest-ranking heading.
  it("is owned by its highest-ranking heading", () => {
    const owner = kid(groupDocument("[\n![p](p.png)\n## Owner\ntext\n### Deeper\ndeep\n]\n"), 0);
    expect([owner.heading_group, owner.heading_level]).toEqual([true, 2]);
    expect(kid(owner, 0).type).toBe("image");
    expect(owner.children.at(-1)?.heading_group).toBe(true);
  });

  it("splits into sibling sections when several share its top rank", () => {
    const page = "## Page\n[\n### A\na\n\n![b](b.png)\n### B\nb\n]\nafter\n";
    const section = kid(groupDocument(page), 0);
    const box = kid(section, 1);
    expect(box.heading_group).toBe(false);
    expect(box.children).toHaveLength(2);
    const [a, b] = box.children as [GroupNode, GroupNode];
    expect(a.heading_group && b.heading_group, "each section is its heading's card").toBe(true);
    expect(a.children.at(-1)?.type, "a line between two is the one before's").toBe("image");
    expect(section.children.at(-1)?.content).toBe("after");
    const closed = kid(groupDocument(page.replace("a\n\n![b]", "a\n<<<\n![b]")), 0);
    expect(kid(kid(kid(closed, 1), 1), 0).type, "after a `***` it opens the next").toBe("image");
  });

  it("of groups is no card, yet bounds its run", () => {
    const root = groupDocument(`[\n${TILES}]\n\n[\n${TILES}]\n`);
    expect(root.children.map((c) => c.glued_content_group)).toEqual([false, false]);
    expect(root.children.map((c) => c.children.length)).toEqual([2, 2]);
    for (const c of root.children) expect(runs(c)).toEqual([[0, 1]]);
  });

  it("nests past the card depth limit", () => {
    expect(leaves("[\n[\n[\nA\nB\n]\n[\nC\nD\n]\n]\n]\n")).toEqual(["A", "B", "C", "D"]);
  });

  it("of groups survives the collapse", () => {
    const inner = [0, 1].map(() => {
      const card = new GroupNode("", "group");
      card.glued_content_group = true;
      card.children = [new GroupNode("x", "text"), new GroupNode("x", "text")];
      return card;
    });
    const outer = new GroupNode("", "group");
    outer.children = inner;
    const root = new GroupNode("", "root");
    root.children = [outer];
    collapseGroups(root);
    expect(root.children).toEqual([outer]);
    expect(outer.children).toEqual(inner);
  });
});

describe("a link label", () => {
  it("of two lines with a blank line between is a card", () => {
    const card = kid(groupDocument("[\nShared with me\n\nRecent\n](/shared)\n"), 0);
    expect([card.type, card.link_url]).toEqual(["group", "/shared"]);
    expect(card.children.map((c) => c.content)).toEqual(["Shared with me", "Recent"]);
    const pair = kid(groupDocument("[\n[\nA\nB\n](/a)\n[\nC\nD\n](/c)\n]\n"), 0);
    expect(pair.glued_content_group, "a group of link cards is a group of groups").toBe(false);
    expect(pair.children.map((c) => c.link_url)).toEqual(["/a", "/c"]);
  });
});

describe("a bracket", () => {
  it("unmatched prints as text", () => {
    expect(leaves("[\na\n\nb\n")).toContain("[");
    expect(leaves("a\n\n]\n\nb\n")).toContain("]");
  });

  it("indented, fenced, escaped or inside a line stays text", () => {
    for (const doc of [
      "- item\n\n  [\n\n  a\n\n  ]\n",
      "```\n[\na\n]\n```\n",
      "\\[\na\n\nb\n\\]\n",
      "[A] [B]\n\nnext\n",
    ]) {
      expect(
        walk(groupDocument(doc)).some((n) => n.glued_content_group),
        doc,
      ).toBe(false);
    }
  });
});

describe("the scanner", () => {
  it("matches a stack over lines; an unmatched mark makes nothing", () => {
    const groups = scanGroups(kit, "a\n]\n[\nb\n[\nc\nd\n]\n][\ne\nf\n]\n[\n", [], 0);
    expect(groups.map((g) => g.inner)).toEqual(["b\n[\nc\nd\n]\n", "e\nf\n"]);
    expect(groups.every((g) => g.url === null)).toBe(true);
  });

  it("leaves out the links inside a group and keeps the rest in order", () => {
    const text = "[a](/a)\n[\n[b](/b)\n]\n[c](/c)\n";
    expect(scanBracketConstructs(kit, linkSource(text), 0).map((c) => c.url ?? c.inner)).toEqual([
      "/a",
      "[b](/b)\n",
      "/c",
    ]);
  });
});

// The `[` above a row and the `]` below it end it for the spacer edge
// test, so a cell that is only `+++++` at a bracketed row's edge stays the row's space.
describe("a spacer cell at a bracketed row's edge", () => {
  const spaces = (node: GroupNode): unknown[] =>
    walk(node).map((n) => [n.type, n.content, n.spacer_lead, n.spacer_trail, n.spacer_beside]);
  const item = "\n\n|||\n\n- Item | [Link](/x)\n";

  it("stays the row's space, as it does unbracketed", () => {
    for (const [row, bracketed] of [
      ["+++++ +++++\n|||\nAlpha\n", "[\n+++++ +++++\n|||\nAlpha\n]\n"],
      ["Alpha\n|||\n+++++\n", "[\nAlpha\n|||\n+++++\n]\n"],
      [`+++++ +++++${item}`, `[\n+++++ +++++${item}]\n`],
    ] as const) {
      expect(spaces(groupDocument(bracketed)), bracketed).toEqual(spaces(groupDocument(row)));
    }
  });

  it("stays beside the item under a heading, where the brackets keep the title out", () => {
    const card = kid(groupDocument(`#### T\n\n[\n+++++ +++++${item}]\n`), 0);
    expect(spaces(card)[2]).toEqual(["list_item", "", "+++++ +++++", null, true]);
  });
});

// md2ui `431a6e8`: groups nest up to a limit of their own, 64 deep. A `[` deeper and its
// `]` stay text, so nesting of any depth groups without exhausting the stack.
describe("groups past the group depth limit", () => {
  const LIMIT = 64;
  /** Groups `depth` deep, a line in each above the next. */
  const nested = (depth: number): string =>
    `${Array.from({ length: depth }, (_, i) => `[\nline ${i}\n`).join("")}end\n${"]\n".repeat(depth)}`;
  const height = (node: GroupNode): number =>
    1 + Math.max(0, ...node.children.map((c) => height(c)));
  const lines = (depth: number): string[] => Array.from({ length: depth }, (_, i) => `line ${i}`);

  it("nest to the limit", () => {
    const root = groupDocument(nested(LIMIT));
    expect(leaves(nested(LIMIT))).toEqual([...lines(LIMIT), "end"]);
    expect(height(root)).toBe(LIMIT + 2); // the root, each group, a line
  });

  it("past it, the `[` and its `]` are lines of the deepest group", () => {
    const deep = LIMIT + 1;
    const all = lines(deep);
    expect(leaves(nested(deep))).toEqual([...all.slice(0, -1), "[", all.at(-1), "end", "]"]);
    expect(height(groupDocument(nested(deep)))).toBe(LIMIT + 2);
  });

  it("counts the groups that already hold the text", () => {
    expect(scanGroups(kit, "[\na\n]\n", [], LIMIT - 1)).toHaveLength(1);
    expect(scanGroups(kit, "[\na\n]\n", [], LIMIT)).toEqual([]);
  });

  it("counts through a link card", () => {
    // 60 groups around a link card holding 5: the card's fifth is group 65.
    const card = `[\n${nested(5)}](/x)\n`;
    const deep = `${"[\n".repeat(LIMIT - 4)}${card}${"]\n".repeat(LIMIT - 4)}`;
    expect(leaves(deep)).toEqual([...lines(4), "[", "line 4", "end", "]"]);
  });

  it("three thousand deep groups as one", () => {
    // Past any engine's stack before the limit (Node's at about 1,000 levels); md2ui
    // tests 10,000, which costs seconds here on a loaded machine.
    const root = groupDocument(`${"[\n".repeat(3_000)}a\nb\n${"]\n".repeat(3_000)}`);
    expect(height(root)).toBe(3); // the root, the groups as one, a line
  });
});
