// `## Separators` is gone: a cut draws a rule or nothing (md2ui 986fbb2; md2ui's
// `tests/separator_display_tests.py`). `Bar: show` and `Dash: show` no longer paint the
// `|` back into a gap; a literal one is written escaped, and a line comes from
// ` || ` or `## Vertical Rule` `Draw: yes`.
import type { DisplayEntry } from "@md2ui/contracts";
import { expect, test } from "vitest";
import { parseTheme } from "../src/theme/parse.ts";
import { paintMarkdown } from "./scene-kit.ts";

const OLD = "## Separators\nBar: show\nDash: show\n";
const painted = (md: string, theme: string): DisplayEntry[] =>
  paintMarkdown(md, theme, 600).painted.list.entries as DisplayEntry[];
const texts = (list: DisplayEntry[]): string[] =>
  list.flatMap((e) => (e.type === "text" ? [e.runs.map((r) => r.text).join("")] : []));
const rules = (list: DisplayEntry[]): DisplayEntry[] =>
  list.filter((e) => e.type === "line" && e.x0 === e.x1);

test("a `## Separators` block reads as nothing", () => {
  expect(Object.hasOwn(parseTheme(OLD), "separators")).toBe(false);
  expect(parseTheme(OLD)).toEqual(parseTheme(""));
});

test("a cut draws no glyph back, whatever `## Separators` said", () => {
  const list = painted("Alpha | Beta", OLD);
  expect(texts(list)).toEqual(["Alpha", "Beta"]);
  expect(rules(list)).toEqual([]);
});

test("a drawn separator is always a rule", () => {
  const list = painted("Alpha | Beta - Gamma", `${OLD}## Vertical Rule\nDraw: yes\n`);
  // A spaced ` - ` is text (md2ui 4d39864): only the ` | ` gap draws.
  expect(texts(list)).toEqual(["Alpha", "Beta - Gamma"]);
  expect(rules(list)).toHaveLength(1);
});
