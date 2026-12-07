// Linear-time budgets. Timing budgets, so they run in `pnpm perf` only (ADR-004).
//
// Two floods of unclosed markers: the gate keeps the correctness half, on the same inputs,
// in batch-67.test.ts and batch-69.test.ts. The regressions these guard are regex
// backtracking inside one `RegExp.exec` call, which no call count sees. Budgets are md2ui's
// own: agent_records_tests.test_a_heading_of_unclosed_markers_reads_in_linear_time and
// inline_span_nesting_tests.test_a_line_of_unclosed_underscores_parses_in_linear_time.
//
// The link constructs and a split's pieces (md2ui 830e063, 7fbace6): md2ui counts executed
// lines in multiline_link_tests and markdown_data_point_tests; JS has no such count without
// instrumenting, so each shape here is sized to take several times the budget when the
// work is quadratic again.
import { describe, expect, test } from "vitest";
import { parseInlineSpans } from "../src/actions/inline-spans.ts";
import { isGroupLink } from "../src/group/constructs.ts";
import { detectDataPoints } from "../src/group/detect/detector.ts";
import type { DataPoint } from "../src/group/detect/types.ts";
import { groupDocument, groupMarkdown } from "../src/group/grouper.ts";
import { linkSource, scanLinks } from "../src/group/link-scan.ts";
import { RegexKit } from "../src/group/py/re.ts";
import { partitionRanges, type Range } from "../src/group/ranges.ts";
import { partitionDataPoints } from "../src/group/split-apply.ts";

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

// md2ui 7fbace6: a split's pieces hand out their values and spans by bisection. A walk from
// the first piece for each value took 2 s (values) and 1.7 s (spans) at half this count.
describe("a line of 51,200 pieces, each holding one value", () => {
  const pieces = Array.from({ length: 51_200 }, (_, i) => `v${String(i).padStart(6, "0")}`);
  const content = pieces.join(" ");
  const result = pieces.map((piece) => ["text", piece] as const);
  const spans: Range[] = pieces.map((_, i) => [i * 8 + 1, i * 8 + 7]);

  test("hands out its data points within the budget", () => {
    const dps = spans.map(
      ([start, end]): DataPoint => ({ type: "number", matched: "", value: 0, start, end }),
    );
    expect(took(() => partitionDataPoints(content, dps, result))).toBeLessThan(BUDGET_MS);
  });

  test("hands out its paren/quote spans within the budget", () => {
    expect(took(() => partitionRanges(content, spans, result))).toBeLessThan(BUDGET_MS);
  });
});

// md2ui 7fbace6: a link reads the text around it in place. Copying its line before it and
// the text after it took 4 s at half this count.
test("51,200 row links on one line each ask whether they stand alone, within the budget", () => {
  const kit = new RegexKit();
  const line = Array.from({ length: 51_200 }, (_, i) => `[a ... b${i}](u)`).join(" ");
  const links = scanLinks(kit, linkSource(line));
  expect(links).toHaveLength(51_200);
  expect(took(() => links.map((c) => isGroupLink(kit, c, line)))).toBeLessThan(BUDGET_MS);
});

// A line of row links, end to end: `isGroupLink` alone (above) missed two quadratic costs
// beside it, the ellipsis pause read to the line end from every ` ... ` and the element
// spans cut out of a copy one at a time. Together they took 4.8 s here.
test("12,800 row links on one line group within the budget", () => {
  const line = Array.from({ length: 12_800 }, (_, i) => `[a ... b${i}](u)`).join(" ");
  expect(took(() => groupMarkdown(`${line}\n`))).toBeLessThan(BUDGET_MS);
});

// The detector's link and image patterns run a label to its `]`, or to the end when none
// comes: tried from every `[`, 32,000 unclosed links took 4.4 s to group, and 16,000
// unclosed images 2.8 s to detect.
test("32,000 unclosed links on one line group within the budget", () => {
  expect(took(() => groupMarkdown(`${"[a ".repeat(32_000)}\n`))).toBeLessThan(BUDGET_MS);
});

test("16,000 unclosed images on one line are detected within the budget", () => {
  const kit = new RegexKit();
  expect(took(() => detectDataPoints("![a ".repeat(16_000), kit))).toBeLessThan(BUDGET_MS);
});

// The image split's picture pattern runs its label the same way (md2ui `a92b644`): tried
// from every `![`, the split was quadratic. 64,000 unclosed images took about 3 s to
// group in Firefox and WebKit, nearly all in `splitImages` (Chromium's regex engine falls
// back to a linear one on such backtracking, so it stayed near 0.2 s there).
test("64,000 unclosed images on one line group within the budget", () => {
  expect(took(() => groupMarkdown(`${"![a ".repeat(64_000)}\n`))).toBeLessThan(BUDGET_MS);
});
