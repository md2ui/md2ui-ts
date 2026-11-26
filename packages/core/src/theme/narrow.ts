// The theme a narrow page is drawn with: every `narrow` twin in place of its key.
// Ported from md2ui's `pipeline/theme_narrow.py` (md2ui ADR-503).
//
// `Font size narrow` and the `Padding … narrow` keys replace their base values on a
// page under 768px (`WIDE_BREAKPOINT`, the breakpoint the image `_wide` twins and
// `Layout: Auto` use). The page decides, not the box a text sits in, so a page switches
// every size together. Nothing downstream learns about bands: a view picks the theme
// once per page width and lays out, measures and paints with it as with any theme.
//
// md2ui holds the last narrow copy in a module-level cache; here the caller that picks
// the band holds it (the view's prepared document), so this stays a pure function.
import type {
  PaddingBox,
  ResolvedTheme,
  TextPatchProperty,
  TextStyle,
  TextStylePatch,
} from "@md2ui/contracts";
import { type Draft, deepCopy } from "./model.ts";

/**
 * md2ui `narrow_theme`: `theme` with every `narrow` twin applied, or `theme` itself when
 * it declares none, so a theme with no twin keeps its identity and draws as before.
 */
export function narrowTheme(theme: ResolvedTheme): ResolvedTheme {
  if (twins(theme).next().done === true) return theme;
  const narrow = deepCopy(theme);
  for (const apply of twins(narrow)) apply();
  return narrow;
}

const SIDES = Object.freeze(["top", "left", "right", "bottom"] as const);

/**
 * Every text style, level text patch and padding box under `value` that declares a twin,
 * each as the edit that applies it. Read-only until an edit is called.
 */
function* twins(value: unknown): Generator<() => void> {
  if (Array.isArray(value)) {
    for (const item of value) yield* twins(item);
    return;
  }
  if (value === null || typeof value !== "object") return;
  if (isPatch(value)) {
    const style = value.style;
    const size = style.font_size_narrow;
    if (value.declared.includes("font_size_narrow") && size !== null) {
      yield () => {
        // A level's own style that states only the twin still sets the size there.
        declare(value, "font_size");
        style.font_size = size;
      };
    }
    return;
  }
  if (isTextStyle(value)) {
    const size = value.font_size_narrow;
    if (size !== null) {
      yield () => {
        value.font_size = size;
      };
    }
    return;
  }
  if (isPaddingBox(value)) {
    const { narrow } = value;
    if (Object.keys(narrow).length > 0) {
      yield () => {
        // A side's own twin, else the all-sides one: a side twin wins, as a side key does.
        for (const side of SIDES) value[side] = narrow[side] ?? narrow.all ?? value[side];
      };
    }
    return;
  }
  for (const child of Object.values(value)) yield* twins(child);
}

function isPatch(value: object): value is Draft<TextStylePatch> {
  return "declared" in value && "style" in value;
}

function isTextStyle(value: object): value is Draft<TextStyle> {
  return "font_size_narrow" in value;
}

function isPaddingBox(value: object): value is Draft<PaddingBox> {
  return "narrow" in value && "top" in value;
}

function declare(patch: Draft<TextStylePatch>, property: TextPatchProperty): void {
  if (patch.declared.includes(property)) return;
  patch.declared.push(property);
  patch.declared.sort();
}
