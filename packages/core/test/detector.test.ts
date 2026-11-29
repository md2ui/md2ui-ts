// Expected values come from md2ui's `DataPointDetector.detect_pipeline` (its offsets are
// code points; here they are UTF-16 indices, so each astral emoji counts two).
import { expect, test } from "vitest";
import { detectDataPoints } from "../src/group/detect/detector.ts";
import { groupMarkdown } from "../src/group/grouper.ts";

test("emphasis underscores are blanked for the scan but offsets keep indexing the text", () => {
  expect(detectDataPoints("___75°___")).toEqual([
    {
      type: "measurement",
      matched: "75°",
      value: { value: 75, unit: "", measurement_type: "temperature" },
      start: 3,
      end: 6,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("snake_5 kg_case")).toEqual([]);
});

test("overlapping matches keep the longest: the trailing symbol wins the whole amount", () => {
  expect(detectDataPoints("$2.36 €")).toEqual([
    {
      type: "currency",
      matched: "$2.36 €",
      value: { amount: 2.36, currency: "EUR" },
      start: 0,
      end: 7,
      is_approximate: false,
    },
  ]);
});

test("offsets are UTF-16 indices; an emoji carries its character and code point", () => {
  expect(detectDataPoints("😀 5 kg")).toEqual([
    {
      type: "emoji",
      matched: "😀",
      value: {
        emojis: [{ char: "😀", codepoint: "U+1F600" }],
        count: 1,
        text: "😀",
      },
      start: 0,
      end: 2,
      is_approximate: false,
    },
    {
      type: "quantity",
      matched: "5 kg",
      value: { value: 5, unit: "kg" },
      start: 3,
      end: 7,
      is_approximate: false,
    },
  ]);
});

test("a date is stored as md2ui's ISO string, a datetime beside its date", () => {
  expect(detectDataPoints("March 5, 2026 at 4:45 PM")[0]?.value).toEqual({
    datetime: "2026-03-05T16:45:00",
    date: "2026-03-05T00:00:00",
    hour: 16,
    minute: 45,
    second: 0,
    subtype: "datetime",
    has_year: true,
  });
});

test("a link keeps the emoji of its label", () => {
  const [link] = detectDataPoints("[🎉 party](http://x.com)");
  expect(link).toMatchObject({ type: "link", start: 0, end: 24 });
  expect(link?.value).toMatchObject({
    text: "🎉 party",
    emojis: [{ char: "🎉", codepoint: "U+1F389" }],
  });
});

test("an impossible date is no data point", () => {
  expect(detectDataPoints("2023-02-29")).toEqual([]);
});

test("repeated dots before a trailing symbol are an amount only as thousands", () => {
  // Three dot groups cannot be an amount: the date or version reads as itself and
  // the € stays text.
  expect(detectDataPoints("25.12.2021 €")).toEqual([
    {
      type: "date",
      matched: "25.12.2021",
      value: { datetime: "2021-12-25T00:00:00", subtype: "full", has_year: true },
      start: 0,
      end: 10,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("1.2.3 €")).toMatchObject([
    { type: "version", matched: "1.2.3", start: 0, end: 5 },
  ]);
  expect(detectDataPoints("1.234.567 €")).toMatchObject([
    {
      type: "currency",
      matched: "1.234.567 €",
      value: { amount: 1234567, currency: "EUR" },
      start: 0,
      end: 11,
    },
  ]);
});

test("a bare hour with a year is minute 0", () => {
  expect(detectDataPoints("February 4, 2026, 3 PM")).toMatchObject([
    {
      type: "date",
      matched: "February 4, 2026, 3 PM",
      value: { datetime: "2026-02-04T15:00:00", hour: 15, minute: 0, has_year: true },
    },
  ]);
});

test("lines holding a dotted non-amount or a bare hour group", () => {
  for (const line of ["Price: 25.12.2021 €", "Build 1.2.3 €", "Meeting: February 4, 2026, 3 PM"])
    expect(groupMarkdown(line).children.length).toBeGreaterThan(0);
});

// md2ui 22c51ca (markdown_data_point_tests, data_point_detector_date_range_tests): a guard
// type keeps its span but builds no value; a guard parser that can reject a match still does.
test("guard data points carry no value, and a rejecting guard still rejects", () => {
  const guards = [
    ["Call (555) 123-4567", "phone"],
    ["Mail ana@example.com", "email"],
    ["See https://example.com/x", "url"],
    ["Ship v2.1.0", "version"],
    ["In Q3 2023", "quarter"],
    ["Jan 12-28, 2026", "date_range"],
    ["A 1920x1080 screen", "dimension"],
    ["Fees 15-20%", "range"],
    ["Opens 3 PM", "time"],
  ] as const;
  for (const [text, type] of guards) {
    const hit = detectDataPoints(text).find((d) => d.type === type);
    expect(hit, text).toBeDefined();
    expect(hit?.value, text).toBeNull();
  }
  expect(detectDataPoints("February 30-31, 2026").some((d) => d.type === "date_range")).toBe(false);
  expect(detectDataPoints("+1 555").some((d) => d.type === "phone")).toBe(false);
});

// md2ui's currency shorthand parsers (data_point_detector).
test("currency shorthand suffixes K, B and T scale the amount of a symbol-led price", () => {
  expect(detectDataPoints("€1.2B")).toEqual([
    {
      type: "currency",
      matched: "€1.2B",
      value: { amount: 1200000000.0, base_value: 1.2, magnitude: "B", currency: "EUR" },
      start: 0,
      end: 5,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("£500K")).toEqual([
    {
      type: "currency",
      matched: "£500K",
      value: { amount: 500000.0, base_value: 500.0, magnitude: "K", currency: "GBP" },
      start: 0,
      end: 5,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("¥2T")).toEqual([
    {
      type: "currency",
      matched: "¥2T",
      value: { amount: 2000000000000.0, base_value: 2.0, magnitude: "T", currency: "JPY" },
      start: 0,
      end: 3,
      is_approximate: false,
    },
  ]);
});

// md2ui currency magnitude-word parsers.
test("currency magnitude words scale the amount of a symbol-led price", () => {
  expect(detectDataPoints("€3.5 million")).toEqual([
    {
      type: "currency",
      matched: "€3.5 million",
      value: { amount: 3500000.0, base_value: 3.5, magnitude: "million", currency: "EUR" },
      start: 0,
      end: 12,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("£2 billion")).toEqual([
    {
      type: "currency",
      matched: "£2 billion",
      value: { amount: 2000000000.0, base_value: 2.0, magnitude: "billion", currency: "GBP" },
      start: 0,
      end: 10,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("¥5 thousand")).toEqual([
    {
      type: "currency",
      matched: "¥5 thousand",
      value: { amount: 5000.0, base_value: 5.0, magnitude: "thousand", currency: "JPY" },
      start: 0,
      end: 11,
      is_approximate: false,
    },
  ]);
});

// md2ui percentage parser.
test("the word percent is a percentage", () => {
  expect(detectDataPoints("5 percent")).toEqual([
    {
      type: "percentage",
      matched: "5 percent",
      value: 5.0,
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_datetime_short_month.
test("a short month datetime reads its hour and minute", () => {
  expect(detectDataPoints("Feb 3, 2026 at 4:45 PM")).toEqual([
    {
      type: "date",
      matched: "Feb 3, 2026 at 4:45 PM",
      value: {
        datetime: "2026-02-03T16:45:00",
        date: "2026-02-03T00:00:00",
        hour: 16,
        minute: 45,
        second: 0,
        subtype: "datetime",
        has_year: true,
      },
      start: 0,
      end: 22,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_datetime_iso.
test("an ISO date with a time after at is a datetime", () => {
  expect(detectDataPoints("2024-01-15 at 14:30")).toEqual([
    {
      type: "date",
      matched: "2024-01-15 at 14:30",
      value: {
        datetime: "2024-01-15T14:30:00",
        date: "2024-01-15T00:00:00",
        hour: 14,
        minute: 30,
        second: 0,
        subtype: "datetime",
        has_year: true,
      },
      start: 0,
      end: 19,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_date_day_only.
test("the Nth alone is a day-only date", () => {
  expect(detectDataPoints("the 15th")).toEqual([
    {
      type: "date",
      matched: "the 15th",
      value: { day: 15, subtype: "day_only", has_year: false },
      start: 0,
      end: 8,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_rate_price.
test("a symbol price per unit is a price rate", () => {
  expect(detectDataPoints("$15/hour")).toEqual([
    {
      type: "rate",
      matched: "$15/hour",
      value: { value: 15.0, currency: "USD", per: "hour", rate_type: "price" },
      start: 0,
      end: 8,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_rate_percentage.
test("a percentage with a period is a percentage rate", () => {
  expect(detectDataPoints("5% annual")).toEqual([
    {
      type: "rate",
      matched: "5% annual",
      value: { value: 5.0, period: "annual", rate_type: "percentage" },
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_rate_generic.
test("a number per unit is a generic rate", () => {
  expect(detectDataPoints("10 per hour")).toEqual([
    {
      type: "rate",
      matched: "10 per hour",
      value: { value: 10.0, per: "hour", rate_type: "generic" },
      start: 0,
      end: 11,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_ranking_place.
test("an ordinal or word before place is a ranking", () => {
  expect(detectDataPoints("first place")).toEqual([
    {
      type: "ranking",
      matched: "first place",
      value: { rank: 1, format: "place" },
      start: 0,
      end: 11,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("3rd place")).toEqual([
    {
      type: "ranking",
      matched: "3rd place",
      value: { rank: 3, format: "place" },
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_measurement_height.
test("feet and inches are a height", () => {
  expect(detectDataPoints("5 feet 10 inches")).toEqual([
    {
      type: "measurement",
      matched: "5 feet 10 inches",
      value: { feet: 5, inches: 10, total_inches: 70, measurement_type: "height" },
      start: 0,
      end: 16,
      is_approximate: false,
    },
  ]);
});

// md2ui grade score parser.
test("a letter grade is a score with a numeric value", () => {
  expect(detectDataPoints("A+ grade")).toEqual([
    {
      type: "score",
      matched: "A+ grade",
      value: { grade: "A+", numeric: 4.3 },
      start: 0,
      end: 8,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("B- rating")).toEqual([
    {
      type: "score",
      matched: "B- rating",
      value: { grade: "B-", numeric: 2.7 },
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui file-size parser.
test("bytes is a file size", () => {
  expect(detectDataPoints("500 bytes")).toEqual([
    {
      type: "file_size",
      matched: "500 bytes",
      value: { value: 500.0, unit: "B", bytes: 500.0 },
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui fraction parser.
test("vulgar fraction characters sum into one number", () => {
  expect(detectDataPoints("½¼")).toEqual([
    {
      type: "number",
      matched: "½¼",
      value: { value: 0.75, notation: "1/2 + 1/4", chars: "½¼", type: "fraction" },
      start: 0,
      end: 2,
      is_approximate: false,
    },
  ]);
});

// md2ui currency-code parser.
test("an ISO code before an amount is a currency", () => {
  expect(detectDataPoints("MXN 85.00")).toEqual([
    {
      type: "currency",
      matched: "MXN 85.00",
      value: { amount: 85.0, currency: "MXN" },
      start: 0,
      end: 9,
      is_approximate: false,
    },
  ]);
});

// md2ui trailing-symbol currency parser.
test("a trailing euro sign makes an amount a currency, with thousands separators", () => {
  expect(detectDataPoints("1,234.56 €")).toEqual([
    {
      type: "currency",
      matched: "1,234.56 €",
      value: { amount: 1234.56, currency: "EUR" },
      start: 0,
      end: 10,
      is_approximate: false,
    },
  ]);
  expect(detectDataPoints("1,234 €")).toEqual([
    {
      type: "currency",
      matched: "1,234 €",
      value: { amount: 1234.0, currency: "EUR" },
      start: 0,
      end: 7,
      is_approximate: false,
    },
  ]);
});

// md2ui parse_datetime_long_month (12 AM).
test("12:30 AM is hour 0", () => {
  expect(detectDataPoints("February 3, 2026 at 12:30 AM")).toEqual([
    {
      type: "date",
      matched: "February 3, 2026 at 12:30 AM",
      value: {
        datetime: "2026-02-03T00:30:00",
        date: "2026-02-03T00:00:00",
        hour: 0,
        minute: 30,
        second: 0,
        subtype: "datetime",
        has_year: true,
      },
      start: 0,
      end: 28,
      is_approximate: false,
    },
  ]);
});
