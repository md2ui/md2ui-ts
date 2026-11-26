// A `= #` line is text styled as that heading level (md2ui 60f0f5b; md2ui's
// `tests/markdown_preprocessing_tests.py`): it opens no section and takes only the
// heading's text style, never its box (md2ui ADR-409).
import { expect, test } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const leaves = (n: GroupNode): GroupNode[] =>
  n.children.length === 0 ? [n] : n.children.flatMap(leaves);
const read = (n: GroupNode): [string, string, number] => [n.type, n.content, n.atx_level];
const runs = (n: GroupNode): number[] =>
  [...(n.repeated_children?.values() ?? [])].map((r) => r.length);

test("a heading-style line is text at that level", () => {
  expect(leaves(groupDocument("Intro\n\n= # Big\n\nAfter")).map(read)).toEqual([
    ["text", "Intro", 0],
    ["text", "Big", 1],
    ["text", "After", 0],
  ]);
});

test("a heading-style line keeps a card run, and its value", () => {
  const one =
    "### Basic\n\n= ### Price\n\nfor one\n\n" +
    "### Pro\n\nTwelve\n\nfor teams\n\n" +
    "### Max\n\nThirty\n\nfor all\n";
  let root = groupDocument(one);
  expect(runs(root)).toEqual([3]);
  expect(read(root.children[0]?.children[1] as GroupNode)).toEqual(["text", "Price", 3]);
  const all = one
    .replace("= ### Price", "= ## $12")
    .replace("Twelve", "= ## $24")
    .replace("Thirty", "= ## $48");
  root = groupDocument(all);
  expect(runs(root)).toEqual([3]);
  root.children.forEach((card, i) => {
    const leaf = card.children[1] as GroupNode;
    expect([leaf.content, leaf.atx_level]).toEqual([["$12", "$24", "$48"][i], 2]);
    expect(leaf.data_points.map((p) => p.type)).toEqual(["currency"]);
  });
});

test("a heading-style line inside a list item or a quote", () => {
  for (const [text, kind] of [
    ["- = # x\n- y", "list_item"],
    ["> = # x", "blockquote"],
  ] as const) {
    expect(read(leaves(groupDocument(text))[0] as GroupNode), text).toEqual([kind, "x", 1]);
  }
});

test("a near heading-style line stays text", () => {
  for (const line of ["= #", "=# x", "= x", "= ####### x"]) {
    expect(leaves(groupDocument(`Text\n\n${line}\n\nMore`)).map(read), line).toEqual([
      ["text", "Text", 0],
      ["text", line, 0],
      ["text", "More", 0],
    ]);
  }
});
