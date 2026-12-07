// Malformed values stay text instead of failing the document.
// md2ui fdfb967 (detector_parsers: an amount with its decimal point written twice is not
// an amount; tests/data_point_detector_currency_tests.py
// test_trailing_symbol_two_dot_points_is_not_an_amount,
// test_trailing_symbol_two_comma_points_is_not_an_amount,
// test_trailing_symbol_reported_malformed_amount_is_not_an_amount) and
// md2ui c54802d (grouper_displays: a letter grade is not a fraction, so it draws no unit
// ratio; tests/datapoint_grouping_tests.py
// test_a_grade_with_a_one_word_rest_is_not_a_unit_ratio,
// test_a_grade_beside_a_one_word_cell_is_not_a_unit_ratio).
import { expect, test } from "vitest";
import { detectDataPoints } from "../src/group/detect/detector.ts";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

function displays(root: GroupNode, kind: string): GroupNode[] {
  const own = root.datapoint_display === kind ? [root] : [];
  return [...own, ...root.children.flatMap((c) => displays(c, kind))];
}

function allDisplays(root: GroupNode): (string | null)[] {
  return [root.datapoint_display, ...root.children.flatMap(allDisplays)];
}

// md2ui: test_trailing_symbol_two_dot_points_is_not_an_amount (and the ',' and reported cases)
test("an amount whose decimal point is written twice is not a currency, and the line groups", () => {
  for (const amount of ["1,2.3.4$", "1.2,3,4€", "12.501,2341,234$"]) {
    const text = `Total: ${amount}`;
    expect(
      detectDataPoints(text).filter((d) => d.type === "currency"),
      text,
    ).toEqual([]);
    expect(() => groupDocument(text), text).not.toThrow();
  }
});

test("an amount with one decimal point still parses to the same value", () => {
  const amount = (text: string) => detectDataPoints(text).find((d) => d.type === "currency")?.value;
  expect(amount("1,234.56 €")).toEqual({ amount: 1234.56, currency: "EUR" });
  expect(amount("1.234,56 €")).toEqual({ amount: 1234.56, currency: "EUR" });
});

// md2ui: test_a_grade_with_a_one_word_rest_is_not_a_unit_ratio
test("a grade with a one-word rest draws no display", () => {
  const ast = groupDocument("Grade B+");
  expect(displays(ast, "unit_ratio"), String(allDisplays(ast))).toEqual([]);
  expect(allDisplays(ast).filter((d) => d !== null)).toEqual([]);
});

// md2ui: test_a_grade_beside_a_one_word_cell_is_not_a_unit_ratio
test("a grade beside a one-word cell draws no display", () => {
  const ast = groupDocument("Grade A | done");
  expect(displays(ast, "unit_ratio"), String(allDisplays(ast))).toEqual([]);
  expect(allDisplays(ast).filter((d) => d !== null)).toEqual([]);
});

// md2ui: test_unit_ratio_leaf_trailing_word, test_unit_ratio_pair
test("a real fraction with a one-word unit still draws its unit ratio", () => {
  const leaf = displays(groupDocument("25/100 progress"), "unit_ratio");
  expect(leaf.map((n) => n.datapoint_payload)).toEqual([{ value: 25, max: 100, unit: "progress" }]);
  const pair = displays(groupDocument("750/1800 Kcal"), "unit_ratio");
  expect(pair.map((n) => n.datapoint_payload)).toEqual([{ value: 750, max: 1800, unit: "Kcal" }]);
});
