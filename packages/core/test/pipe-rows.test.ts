// `|||` rows (md2ui fa7e09b; md2ui's `tests/pipe_rows_tests.py`). `|||` alone on its
// line, in column 0, divides a row into cells: what `:::` did until 2026-11-25, with
// every option carried over (`|||2`, `||| 1 1.5`, `||| 1 >`, the mistyped fallback).
// `| | |` and `||||` are GFM table rows of empty cells, an indented `|||` is a list
// item's, a `|||` right under a table ends it, and a leftover `:::` is text. md2ui's
// `check` test (`colon-divider`) is not ported: `check` is not.
import { describe, expect, it } from "vitest";
import { breakNodeType, stampColumnDivider } from "../src/group/block-splits.ts";
import { groupDocument } from "../src/group/grouper.ts";
import { GroupNode } from "../src/group/node.ts";
import { RegexKit } from "../src/group/py/re.ts";

const kit = new RegexKit();
const walk = (n: GroupNode): GroupNode[] => [n, ...n.children.flatMap(walk)];
const rows = (n: GroupNode): GroupNode[] => walk(n).filter((x) => x.column_row_group);
const texts = (n: GroupNode): string[] =>
  walk(n)
    .map((x) => x.content)
    .filter((c) => c !== "");
const theRow = (md: string): GroupNode => {
  const found = rows(groupDocument(md));
  expect(found, md).toHaveLength(1);
  return found[0] as GroupNode;
};

const ARTIST = "[\n![](a.jpg)\n|||\n**Artist A**\n\n12M listeners\n]\n";
const ARTIST_B = "[\n![](b.jpg)\n|||\n**Artist B**\n\n3M listeners\n]\n";

describe("the divider line", () => {
  it("is exactly three pipes in column 0", () => {
    expect(breakNodeType(kit, "|||")).toBe("column_divider");
    for (const line of ["||||", "|||||", "| | |", "|  |  |  |", "   |||", "\t|||", "|| |"]) {
      expect(breakNodeType(kit, line), line).toBeNull();
    }
    for (const line of ["a|||", "||| b", "|||x", "see ||| here", "- |||"]) {
      expect(breakNodeType(kit, line), line).toBeNull();
    }
  });

  it("keeps every option `:::` had", () => {
    const stamp = (line: string): unknown[] => {
      const node = new GroupNode(line, "column_divider");
      stampColumnDivider(kit, node, line);
      return [node.column_weight, node.column_weight_wide, node.column_when];
    };
    expect(stamp("|||2")).toEqual([2, null, null]);
    expect(stamp("||| 1 1.5")).toEqual([1, 1.5, null]);
    expect(stamp("||| 1 >")).toEqual([1, null, "wide"]);
    expect(stamp("||| <")).toEqual([null, null, "narrow"]);
    // Mistyped options read as a bare divider.
    expect(breakNodeType(kit, "||| 1 1.5 >")).toBe("column_divider");
    expect(stamp("||| 1 1.5 >")).toEqual([null, null, null]);
    expect(breakNodeType(kit, "|||2px")).toBeNull();
  });

  it("is no longer `:::`", () => {
    for (const line of [":::", "::::", ": : :", ":::2", "::: 1 >"]) {
      expect(breakNodeType(kit, line), line).toBeNull();
    }
  });
});

describe("a `|||` row", () => {
  it("bracketed, is one row of two cells", () => {
    const row = theRow(ARTIST);
    expect(row.children).toHaveLength(2);
    expect(texts(row.children[1] as GroupNode)).toEqual(["**Artist A**", "12M listeners"]);
  });

  it("bracketed and repeated, is one run", () => {
    const section = groupDocument(`## Artists\n${ARTIST}${ARTIST_B}`).children[0] as GroupNode;
    const found = section.children.filter((c) => c.column_row_group);
    expect(found).toHaveLength(2);
    expect(found[0]?.kind_hash).toBe(found[1]?.kind_hash);
    const runs = [...(section.repeated_children?.values() ?? [])];
    expect(runs.some((run) => found.every((r) => run.includes(r)))).toBe(true);
  });

  it("bracketed, ends at its bracket", () => {
    const root = groupDocument("[\nA\n|||\nB\n]\nFooter\n");
    expect(rows(root)).toHaveLength(1);
    expect(texts(rows(root)[0] as GroupNode)).not.toContain("Footer");
    expect(root.children.at(-1)?.content).toBe("Footer");
  });

  it("unbracketed, takes its heading into cell one", () => {
    const row = theRow("## Everything you crave\nDelivered in minutes.\n|||\n[Go](/x)\n");
    expect(walk(row.children[0] as GroupNode).filter((n) => n.type === "heading2")).toHaveLength(1);
    expect(texts(row.children[1] as GroupNode)).toContain("[Go](/x)");
  });

  it("written right under a table ends the table", () => {
    const row = theRow("| a | b |\n|---|---|\n| 1 | 2 |\n|||\nBeside\n");
    const [table, beside] = row.children as [GroupNode, GroupNode];
    expect(table.table_group).toBe(true);
    expect(table.children.filter((c) => c.type === "table_row")).toHaveLength(1);
    expect(texts(beside)).toEqual(["Beside"]);
  });

  it("indented at the top level divides nothing", () => {
    expect(rows(groupDocument("A\n\n  |||\n\nB\n"))).toEqual([]);
  });

  it("indented under a list item divides that item", () => {
    const item = walk(groupDocument("- **Name**\n  |||\n  A line.\n")).find(
      (n) => n.type === "list_item",
    );
    expect(item && rows(item)).toHaveLength(1);
  });
});

describe("a leftover `:::`", () => {
  it("is text", () => {
    const root = groupDocument("A\n:::\nB\n");
    expect(rows(root)).toEqual([]);
    expect(texts(root)).toEqual(["A", ":::", "B"]);
  });

  it("as an admonition, is text", () => {
    const root = groupDocument("::: note\nTake care.\n:::\n");
    expect(rows(root)).toEqual([]);
    expect(texts(root)).toEqual(["::: note", "Take care.", ":::"]);
  });
});

// md2ui 489ad13: a section starts at its heading. A section's cell 1 is everything from
// its heading down to its first `|||`, blank lines or not; what is written above a
// heading joins its section only inside the heading's group, `[` … `]`.
describe("a section", () => {
  it("runs cell one from its heading, blank lines or not", () => {
    const tight = groupDocument("## Plans\n\nLinks\n|||\n### Plan\nTwo seats\n");
    const loose = groupDocument("## Plans\n\nLinks\n\n|||\n\n### Plan\nTwo seats\n");
    expect(tight.toDict(kit)).toEqual(loose.toDict(kit));
    const row = theRow("## Plans\n\nLinks\n|||\n### Plan\nTwo seats\n");
    expect(texts(row.children[0] as GroupNode)).toEqual(["Plans", "Links"]);
    expect(row.children[1]?.heading_group).toBe(true);
  });

  it("leaves a `|||` above its heading in the section before", () => {
    const row = theRow("![i](a.jpg)\n|||\n## Heading\nText\n");
    expect(row.heading_group).toBe(false);
    const [picture, section] = row.children as [GroupNode, GroupNode];
    expect(picture.type).toBe("image");
    expect(section.heading_group).toBe(true);
  });

  it("takes a picture above its heading as cell one inside its group", () => {
    const row = theRow("[\n![i](a.jpg)\n|||\n## Heading\nText\n]\n");
    expect(row.heading_group).toBe(true);
    expect(row.children[0]?.type).toBe("image");
  });

  it("leaves a spring above its heading in the run before", () => {
    const root = groupDocument("![Logo](x.png)\n...\n## Heading\nText\n");
    const section = walk(root).find((n) => n.heading_group);
    expect(section && texts(section)).not.toContain("![Logo](x.png)");
  });
});
