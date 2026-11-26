// The narrow twins (md2ui ADR-503, tests/theme_narrow_tests.py): `Font size` and the
// `Padding` keys take a `narrow` twin that replaces the value on a page under 768px.
import { expect, test } from "vitest";
import { narrowTheme, parseTheme } from "../src/index.ts";
import { baseRoleStyle, scopedTextStyle } from "../src/measure/theme-styles.ts";

// The probe of md2ui's proposals/narrow-font-sizes: a 48pt display line in a padded card.
const CARD_THEME = `## Styling & Spacing

### Root
Padding: 48
Padding narrow: 16

### Heading 2
Padding: 48
Padding narrow: 24
Padding top narrow: 12

## Text Styles

Text
- Font size: 14

Display
- Font name: Inter 24pt
- Font size: 48
- Font size narrow: 36
`;

const sides = (p: { top: number; left: number; right: number; bottom: number }): number[] => [
  p.top,
  p.left,
  p.right,
  p.bottom,
];

test("`Font size narrow` and the `Padding … narrow` keys parse beside their keys", () => {
  const theme = parseTheme(CARD_THEME);
  expect([theme.display?.font_size, theme.display?.font_size_narrow]).toEqual([48, 36]);
  expect(theme.root.padding.top).toBe(48);
  expect(theme.root.padding.narrow).toEqual({ all: 16 });
  const card = theme.sections[2]?.padding;
  expect(card?.top).toBe(48);
  expect(card?.narrow).toEqual({ all: 24, top: 12 });
});

test("every resolved style and box carries its twin field, empty by default", () => {
  const theme = parseTheme("");
  expect(theme.text.font_size_narrow).toBeNull();
  expect(theme.root.padding.narrow).toEqual({});
  expect(theme.code_blocks.padding.narrow).toEqual({});
});

test("a padding twin parses wherever padding does: a link button, a code block", () => {
  const theme = parseTheme(
    "## Links\n### Primary\nPadding: 10\nPadding left narrow: 4\n" +
      "## Code Blocks\nPadding: 12\nPadding narrow: 6\n",
  );
  expect(theme.links.primary.padding?.narrow).toEqual({ left: 4 });
  expect(theme.code_blocks.padding.narrow).toEqual({ all: 6 });
  const narrow = narrowTheme(theme);
  expect(sides(narrow.links.primary.padding ?? theme.root.padding)).toEqual([10, 4, 10, 10]);
  expect(sides(narrow.code_blocks.padding)).toEqual([6, 6, 6, 6]);
});

test("a level's own text style takes the twin, even with no `Font size`", () => {
  const theme = parseTheme(
    "## Styling & Spacing\n\n### Heading 2\n#### Text\n- Font size narrow: 11\n",
  );
  const patch = theme.text_style_overrides["heading:2"]?.text;
  expect(patch?.declared).toContain("font_size_narrow");
  expect(patch?.declared).not.toContain("font_size");
  expect(scopedTextStyle(narrowTheme(theme), "text", ["heading:2"]).font_size).toBe(11);
  expect(scopedTextStyle(theme, "text", ["heading:2"]).font_size).toBe(theme.text.font_size);
  expect(scopedTextStyle(theme, "text", ["heading:2"]).font_size_narrow).toBe(11);
});

test("a side twin wins over `Padding narrow`, whichever is written first", () => {
  const theme = parseTheme(
    "## Styling & Spacing\n\n### Root\nPadding left narrow: 4\nPadding narrow: 16\n",
  );
  expect(sides(narrowTheme(theme).root.padding)).toEqual([16, 4, 16, 16]);
  expect(sides(theme.root.padding)).toEqual([0, 0, 0, 0]);
});

test("a derived tier follows the body's narrow size; one with its own does not", () => {
  const follows = parseTheme("## Text Styles\n\nText\n- Font size: 16\n- Font size narrow: 12\n");
  expect(baseRoleStyle(narrowTheme(follows), "display").font_size).toBe(24);
  const own = parseTheme(
    "## Text Styles\n\nText\n- Font size: 16\n- Font size narrow: 12\n\nDisplay\n- Font size: 40\n",
  );
  expect(own.display?.font_size_narrow).toBeNull();
  expect(baseRoleStyle(narrowTheme(own), "display").font_size).toBe(40);
  // A tier that states only a colour keeps the body's narrow size, scaled.
  const tinted = parseTheme(
    "## Text Styles\n\nText\n- Font size: 16\n- Font size narrow: 12\n\nLead\n- Font color: #112233\n",
  );
  expect([tinted.lead?.font_size, tinted.lead?.font_size_narrow]).toEqual([20, 15]);
});

test("a twin whose value does not read keeps the base size, as md2ui's fallback does", () => {
  const theme = parseTheme("## Text Styles\n\nText\n- Font size: 14\n- Font size narrow: big\n");
  expect(theme.text.font_size_narrow).toBe(14);
});

test("a theme with no twin is its own narrow theme: it draws as before", () => {
  const theme = parseTheme("## Text Styles\n\nText\n- Font size: 14\n");
  expect(narrowTheme(theme)).toBe(theme);
});

test("a theme with twins gets a narrow copy; the base theme is left as it was", () => {
  const theme = parseTheme(CARD_THEME);
  const before = structuredClone(theme);
  const narrow = narrowTheme(theme);
  expect(narrow).not.toBe(theme);
  expect(narrow.display?.font_size).toBe(36);
  expect(sides(narrow.root.padding)).toEqual([16, 16, 16, 16]);
  expect(sides(narrow.sections[2]?.padding ?? theme.root.padding)).toEqual([12, 24, 24, 24]);
  expect(theme).toEqual(before);
});
