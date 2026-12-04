// md2ui `ec017b4` (tests/markdown_preprocessing_tests.py): CRLF and a lone CR read as LF
// before anything reads the text. A server or a host hands the grouper the text as
// received; with CRLF its blank lines were not blank, and `+++` spacers are read before
// preprocessing.
import { expect, test } from "vitest";
import { groupMarkdown } from "../src/index.ts";

const DOC = [
  "# Account",
  "",
  "+++",
  "",
  "__Balance__ ::: ___$1,200___",
  "",
  "Spent ||| Saved",
  "",
  "- [ ] Pay rent",
  "- [x] Pay phone",
  "",
  "[",
  "### Card",
  "",
  "Ends in 4242",
  "]",
  "",
  "| Day | Amount |",
  "| --- | --- |",
  "| Mon | 12 |",
  "",
  "+++++",
  "",
  "Run:",
  "",
  "```sh",
  "make check",
  "make assets",
  "```",
  "",
].join("\n");

test("CRLF and a lone CR group as their LF twin", () => {
  for (const eol of ["\r\n", "\r"]) {
    expect(groupMarkdown(DOC.replaceAll("\n", eol)), JSON.stringify(eol)).toEqual(
      groupMarkdown(DOC),
    );
  }
});

test("a code block's source holds no CR", () => {
  const code = (text: string): string[] => {
    const out: string[] = [];
    const walk = (node: ReturnType<typeof groupMarkdown>): void => {
      if (node.type === "code_block") out.push(node.content);
      node.children.forEach(walk);
    };
    walk(groupMarkdown(text));
    return out;
  };
  for (const eol of ["\r\n", "\r"]) {
    expect(code(DOC.replaceAll("\n", eol))).toEqual(["make check\nmake assets\n"]);
  }
});
