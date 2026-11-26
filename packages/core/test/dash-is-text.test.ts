// A spaced ` - ` is a dash, never a cut (md2ui 4d39864; md2ui's
// `tests/dash_is_text_tests.py`): ` | ` (and ` || `) is the only inline cut. A value range
// was never cut, and `\-` still prints a dash.
import { describe, expect, it } from "vitest";
import { groupDocument, groupMarkdown } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const walk = (n: GroupNode): GroupNode[] => [n, ...n.children.flatMap(walk)];
const leaves = (md: string): string[] =>
  walk(groupDocument(md))
    .filter((n) => n.children.length === 0)
    .map((n) => n.content);
const gaps = (md: string): string[] => walk(groupDocument(md)).flatMap((n) => n.separator_chars);

const SENTENCE = "The lamp itself is fantastic - bright, warm and easy to set up.";

describe("a spaced ` - `", () => {
  it("is a dash in a paragraph, a heading and a list item", () => {
    for (const [doc, line] of [
      [`## Review\n\n${SENTENCE}\n`, SENTENCE],
      ["## Deploying - a guide\n\nText.\n", "Deploying - a guide"],
      [`## Review\n\n- ${SENTENCE}\n- Second point.\n`, SENTENCE],
    ] as const) {
      expect(leaves(doc), doc).toContain(line);
      expect(gaps(doc), doc).toEqual([]);
    }
  });

  it("is text beside an emoji, where ` | ` cuts the badge from its words", () => {
    expect(leaves("## Plans\n\n⭐ - Popular\n")).toEqual(["Plans", "⭐ - Popular"]);
    expect(gaps("## Plans\n\n⭐ - Popular\n")).toEqual([]);
    expect(leaves("## Plans\n\n⭐ | Popular\n")).toEqual(["Plans", "⭐", "Popular"]);
    expect(gaps("## Plans\n\n⭐ | Popular\n")).toEqual(["|"]);
  });

  it("leaves a date range and a time range whole", () => {
    for (const line of ["Sep 10 - Sep 13", "4:00 PM - 9:00 PM"]) {
      const doc = `## Dates\n\n${line}\n`;
      expect(leaves(doc), line).toContain(line);
      expect(gaps(doc), line).toEqual([]);
    }
  });

  it("escaped is the bare dash", () => {
    const bare = `## Review\n\n${SENTENCE}\n`;
    const escaped = `## Review\n\n${SENTENCE.replace(" - ", " \\- ")}\n`;
    expect(groupMarkdown(escaped)).toEqual(groupMarkdown(bare));
  });
});
