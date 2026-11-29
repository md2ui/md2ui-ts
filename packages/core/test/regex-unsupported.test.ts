// The translator handles the constructs md2ui's patterns use. One they do not use throws,
// naming it, so a pattern added later fails loudly instead of matching other strings.
import { expect, test } from "vitest";
import { compile, RegexKit } from "../src/group/py/re.ts";

/** `pattern`, compiled in a kit of its own. */
const re = (pattern: string) => new RegexKit().re(compile(pattern));

test.each([
  ["a literal {", () => compile("a{b"), "unsupported literal {"],
  ["an empty {}", () => compile("a{}"), "unsupported literal {"],
  ["a comment", () => compile("(?#note)a"), "unsupported comment (?#...)"],
  [
    "\\b inside a class",
    () => compile(String.raw`[\b]`),
    String.raw`unsupported \b inside a class`,
  ],
  ["\\B", () => compile(String.raw`\Bx`), String.raw`unsupported escape \B`],
  ["a class opening with ]", () => compile("[]a]"), "unsupported ] opening a class"],
  ["a negated class opening with ]", () => compile("[^]a]"), "unsupported ] opening a class"],
  ["findall with one group", () => re("(a)b").findall("ab"), "unsupported findall with one group"],
  [
    "\\g<name> in a template",
    () => re("(?P<n>a)").sub(String.raw`\g<n>`, "a"),
    String.raw`unsupported \g<name>`,
  ],
  [
    "an escape in a template",
    () => re("a").sub(String.raw`\n`, "a"),
    String.raw`unsupported escape \n`,
  ],
  [
    "text beside a group reference",
    () => re("(a)").sub(String.raw`<\1>`, "a"),
    "unsupported text beside a group reference",
  ],
])("%s throws", (_name, run, message) => {
  expect(run).toThrow(message);
});
