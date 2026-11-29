// md2ui markdown_classified_multi_tests.test_a_list_item_that_is_wholly_a_quote_becomes_the_quote
// (md2ui f5589d8): a list item whose whole content is one quote absorbs it and becomes the quote.
import { expect, test } from "vitest";
import { groupDocument, groupPhases } from "../src/group/grouper.ts";
import { RegexKit } from "../src/group/py/re.ts";

const kit = new RegexKit();
const SOURCE = "- > a\n  > b\n";

test("a list item that is wholly a quote becomes the quote", () => {
  // Phase 2 is the classified-multi pass (after the block, blank-line, table and newline passes).
  const root = groupPhases(SOURCE, kit)[0]?.get("2");
  expect(root?.children.map((c) => [c.type, c.content])).toEqual([["blockquote", "a\nb"]]);

  const final = groupDocument(SOURCE, kit);
  expect(
    final.children.map((c) => [c.type, c.content, c.children.map((k) => [k.type, k.content])]),
  ).toEqual([
    [
      "blockquote",
      "",
      [
        ["text", "a"],
        ["text", "b"],
      ],
    ],
  ]);
});
