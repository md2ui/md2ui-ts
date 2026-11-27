// The return, `<<<` (md2ui 1e9e92c; md2ui's `tests/return_mark_tests.py`). `<<<` alone
// on its line, in column 0, leaves the heading section it is written in, one level per
// line: what follows becomes the section's next sibling. A section inside a group ends
// at `]`, so a `<<<` inside one never climbs past it; with no section open it does
// nothing. `***` is CommonMark's thematic break again, the rule `---` draws. md2ui's
// `check` case (`return-nothing-open`) is not ported: `check` is not.
import { describe, expect, it } from "vitest";
import { breakNodeType } from "../src/group/block-splits.ts";
import { groupDocument, groupMarkdown } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";
import { RegexKit } from "../src/group/py/re.ts";

const kit = new RegexKit();
/** Each child as its type and text, a section as its heading's text. */
const shape = (node: GroupNode | undefined): [string, string][] =>
  (node?.children ?? []).map((c) =>
    c.heading_group ? ["section", c.children[0]?.content ?? ""] : [c.type, c.content],
  );
function section(node: GroupNode, title: string): GroupNode | undefined {
  for (const c of node.children) {
    if (c.heading_group && c.children[0]?.content === title) return c;
    const found = section(c, title);
    if (found) return found;
  }
  return undefined;
}
const cards = (mark: string): string =>
  `# Doc\n\n## Plans\n\n### Pro\n\nbody\n\n### Team\n\nteam body\n\n${mark}\n\nfooter\n`;

describe("the spellings", () => {
  it("`<<<` alone in column 0 is the return", () => {
    for (const line of ["<<<", "<<<  ", "<<<\t"]) {
      expect(breakNodeType(kit, line), line).toBe("section_stop");
    }
    for (const line of [" <<<", "<<<<", "< < <", "<<< back", "a <<<", "<<"]) {
      expect(breakNodeType(kit, line), line).toBeNull();
    }
  });

  it("`***`, `* * *` and `* ***` are drawn lines", () => {
    for (const line of ["***", "* * *", "* ***", "****", "  ***", "*  *  *"]) {
      expect(breakNodeType(kit, line), line).toBe("horizontal_rule");
    }
  });
});

describe("a return", () => {
  it("leaves one level", () => {
    expect(shape(section(groupDocument(cards("<<<")), "Plans"))).toEqual([
      ["heading2", "Plans"],
      ["section", "Pro"],
      ["section", "Team"],
      ["text", "footer"],
    ]);
  });

  it("twice, leaves two levels", () => {
    expect(shape(section(groupDocument(cards("<<<\n\n<<<")), "Doc"))).toEqual([
      ["heading1", "Doc"],
      ["section", "Plans"],
      ["text", "footer"],
    ]);
  });

  it("keeps the tail in order", () => {
    const root = groupDocument("## S\n\na\n\n<<<\n\nb\n\n## T\n\nc\n");
    expect(shape(root)).toEqual([
      ["section", "S"],
      ["text", "b"],
      ["section", "T"],
    ]);
  });

  it("inside a group stops at the bracket", () => {
    const sec = section(
      groupDocument("## Sec\n\n[\n### Card\n\nbody\n\n<<<\n\n<<<\n\nafter\n]\n\nfooter\n"),
      "Sec",
    );
    const group = sec?.children[1];
    expect(group?.heading_group).toBe(false);
    expect(shape(group)).toEqual([
      ["section", "Card"],
      ["text", "after"],
    ]);
    expect(shape(sec).slice(2)).toEqual([["text", "footer"]]);
  });

  it("with no section open does nothing", () => {
    expect(groupMarkdown("alpha\n\n<<<\n\nbeta\n")).toEqual(groupMarkdown("alpha\n\nbeta\n"));
  });

  it("then `---` draws a line between two sections", () => {
    expect(shape(groupDocument("## A\n\nx\n\n<<<\n\n---\n\n## B\n\ny\n"))).toEqual([
      ["section", "A"],
      ["horizontal_rule", "---"],
      ["section", "B"],
    ]);
  });

  it("then `+++` spaces two sections", () => {
    const root = groupDocument("## A\n\nx\n\n<<<\n\n+++\n\n## B\n\ny\n");
    expect(shape(root).map(([type]) => type)).toEqual(["section", "spacer", "section"]);
  });
});

it("`***` after cards draws a line and leaves the footer in the last card", () => {
  expect(shape(section(groupDocument(cards("***")), "Team"))).toEqual([
    ["heading3", "Team"],
    ["text", "team body"],
    ["horizontal_rule", "***"],
    ["text", "footer"],
  ]);
});
