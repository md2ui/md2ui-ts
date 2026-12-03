// md2ui markdown_classified_multi_tests: a list item that is wholly a quote keeps it.
// The list splitter makes one item holding "> a\n> b", and the quote splitter, run on
// the item it just made, nests its one piece under the item: the item stays a list
// item and HOLDS the quote, rather than becoming it or drawing its `>` lines as text.
import { expect, test } from "vitest";
import { groupDocument, groupPhases } from "../src/group/grouper.ts";
import type { GroupNode, NodeType } from "../src/group/node.ts";
import { RegexKit } from "../src/group/py/re.ts";

const kit = new RegexKit();

// A list item whose only content is a quote, in every item kind the list splitter
// reads: its marker as written, the item's type, and, for a task, the `checked` its
// box carries.
const QUOTE_ITEM_MARKERS: readonly (readonly [string, NodeType, boolean | null])[] = [
  ["- ", "list_item", null],
  ["* ", "list_item", null],
  ["1. ", "ordered_item", null],
  ["2) ", "ordered_item", null],
  ["- [ ] ", "task_open", false],
  ["+ [x] ", "task_done", true],
  ["* [X] ", "task_done", true],
];
const ITEM_KINDS: readonly NodeType[] = QUOTE_ITEM_MARKERS.map(([, kind]) => kind);

function items(node: GroupNode): GroupNode[] {
  return [...(ITEM_KINDS.includes(node.type) ? [node] : []), ...node.children.flatMap(items)];
}

function count(node: GroupNode, kind: NodeType): number {
  return (node.type === kind ? 1 : 0) + node.children.reduce((n, c) => n + count(c, kind), 0);
}

/**
 * Groups `frame` with `{item}` replaced by an item that is wholly a quote, of every
 * kind and of one line and two, and asserts the tree holds exactly that item,
 * holding the quote, with a task's box on the item.
 */
function assertItemsKeepTheirQuote(frame: string): void {
  for (const [marker, kind, checked] of QUOTE_ITEM_MARKERS) {
    const pad = " ".repeat(marker.length);
    for (const lines of [["a"], ["a", "b"]]) {
      const body = `${marker}> ${lines[0]}${lines
        .slice(1)
        .map((w) => `\n${pad}> ${w}`)
        .join("")}`;
      const markdown = `${frame.replace("{item}", body)}\n`;
      const root = groupDocument(markdown, kit);
      const found = items(root);
      expect(
        found.map((i) => i.type),
        markdown,
      ).toHaveLength(1);
      const item = found[0] as GroupNode;
      expect([item.type, item.content], markdown).toEqual([kind, ""]);
      const quote = item.children.at(-1) as GroupNode;
      if (checked === null) {
        expect(
          item.children.map((c) => c.type),
          markdown,
        ).toEqual(["blockquote"]);
      } else {
        // The box is the item's own child, before the quote: the marker belongs to
        // the item, not to the quote's first line.
        expect(
          item.children.map((c) => c.type),
          markdown,
        ).toEqual(["drawing_element", "blockquote"]);
        const box = item.children[0] as GroupNode;
        expect(box.drawing_element, markdown).toMatchObject({ checked, marker: true });
        expect(count(quote, "drawing_element"), markdown).toBe(0);
      }
      expect([quote.content, quote.children.map((c) => [c.type, c.content])], markdown).toEqual(
        lines.length === 1
          ? ["a", []]
          : [
              "",
              [
                ["text", "a"],
                ["text", "b"],
              ],
            ],
      );
      expect(count(root, "blockquote"), markdown).toBe(1);
    }
  }
}

test("a list item that is wholly a quote keeps the quote", () => {
  // Phase 2 is the classified-multi pass (after the block, blank-line, table and newline passes).
  const root = groupPhases("- > a\n  > b\n", kit)[0]?.get("2");
  expect(root?.children.map((c) => [c.type, c.children.map((k) => [k.type, k.content])])).toEqual([
    ["list_item", [["blockquote", "a\nb"]]],
  ]);

  // And through the whole pipeline, for every item kind and both lengths.
  assertItemsKeepTheirQuote("{item}");
});

test("a list item that is wholly a quote keeps it under a heading", () => {
  assertItemsKeepTheirQuote("## Card\n\n{item}");
});

test("a list item that is wholly a quote keeps it after a paragraph", () => {
  assertItemsKeepTheirQuote("Intro.\n\n{item}");
  assertItemsKeepTheirQuote("## Card\n\nIntro.\n\n{item}");
});
