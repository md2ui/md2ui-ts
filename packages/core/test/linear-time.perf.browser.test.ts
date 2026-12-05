// Linear-time budgets. Timing budgets, so they run in `pnpm perf` only (ADR-004).
//
// Two floods of unclosed markers: the gate keeps the correctness half, on the same inputs,
// in batch-67.test.ts and batch-69.test.ts. The regressions these guard are regex
// backtracking inside one `RegExp.exec` call, which no call count sees. Budgets are md2ui's
// own: agent_records_tests.test_a_heading_of_unclosed_markers_reads_in_linear_time and
// inline_span_nesting_tests.test_a_line_of_unclosed_underscores_parses_in_linear_time.
//
// The link constructs (md2ui 830e063): md2ui counts executed lines in
// multiline_link_tests; JS has no such count without instrumenting, so each shape here is
// sized to take several times the budget when the work is quadratic again.
import { expect, test } from "vitest";
import { parseInlineSpans } from "../src/actions/inline-spans.ts";
import { groupDocument } from "../src/group/grouper.ts";
import { RegexKit } from "../src/group/py/re.ts";

/** md2ui's limit, in milliseconds; the perf project runs on an idle machine. */
const BUDGET_MS = 1000;

const took = (run: () => void): number => {
  const started = performance.now();
  run();
  return performance.now() - started;
};

test("a 96 KB heading of unclosed markers groups within the budget", () => {
  const flood = "*a _b ".repeat(16000);
  expect(took(() => groupDocument(`# ${flood}\n\nBody\n`))).toBeLessThan(BUDGET_MS);
});

test("a 96 KB line of unclosed `_` openers parses within the budget", () => {
  const kit = new RegexKit();
  const flood = "_a ".repeat(32_000);
  expect(took(() => parseInlineSpans(kit, flood))).toBeLessThan(BUDGET_MS);
});

// A discarded label is scanned with the tables of the text it was cut from. Matched again
// a level, these 32 nests took 4.5 s in Node.
test("32 links nested 990 deep, each discarded to its label, group within the budget", () => {
  const nest = `${"[".repeat(990)}x${"]()".repeat(990)}`;
  const doc = `${Array.from({ length: 32 }, () => nest).join("\n\n")}\n`;
  expect(took(() => groupDocument(doc))).toBeLessThan(BUDGET_MS);
});
