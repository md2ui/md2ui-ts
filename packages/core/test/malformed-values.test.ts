// Malformed values stay text instead of failing the document.
// md2ui fdfb967 (detector_parsers: an amount with its decimal point written twice is not
// an amount; tests/data_point_detector_currency_tests.py
// test_trailing_symbol_two_dot_points_is_not_an_amount,
// test_trailing_symbol_two_comma_points_is_not_an_amount,
// test_trailing_symbol_reported_malformed_amount_is_not_an_amount).
import { expect, test } from "vitest";
import { detectDataPoints } from "../src/group/detect/detector.ts";
import { groupDocument } from "../src/group/grouper.ts";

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
