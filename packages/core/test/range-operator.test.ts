// A range's operator is a hyphen, an en dash or `to` (md2ui e04fd33; md2ui's
// `tests/data_point_detector_range_op_tests.py`). It was the class `[-–to]+`, so any run
// of those letters joined two values (`10ot20%`). An em dash stays a sentence break.
import { expect, test } from "vitest";
import { detectDataPoints } from "../src/group/detect/detector.ts";

const read = (text: string): [string, string][] =>
  detectDataPoints(text).map((p) => [p.type, p.matched]);

test("the three operators join a range, in every pattern that reads one", () => {
  for (const [text, kind] of [
    ["10-20%", "range"],
    ["10–20%", "range"],
    ["10 to 20%", "range"],
    ["10 TO 20%", "range"],
    ["$10-$20", "range"],
    ["30-50 mph", "rate"],
    ["9:00 AM - 5:00 PM", "time"],
  ] as const) {
    expect(read(text), text).toEqual([[kind, text]]);
  }
});

test("letters of the operator, or a doubled one, do not", () => {
  for (const text of ["10ot20%", "10tt20%", "10oo20%", "10--20%"]) {
    expect(
      read(text).filter(([kind]) => kind === "range"),
      text,
    ).toEqual([]);
  }
});

test("an em dash reads as a number and a percentage, not a range", () => {
  expect(read("10—20%")).toEqual([
    ["number", "10"],
    ["percentage", "20%"],
  ]);
});
