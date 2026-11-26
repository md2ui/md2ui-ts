// A narrow page takes the theme's narrow twins (md2ui ADR-503): a view laid out under
// 768px inside the root padding written for wide pages paints with `Font size narrow` and
// `Padding narrow`; at or above it, with the base values. Real measurer, real pipeline.
import type { DisplayEntry, DisplayList } from "@md2ui/contracts";
import { parseTheme, RegexKit } from "@md2ui/core";
import { createPretextMeasurer } from "@md2ui/text-pretext";
import { expect, test } from "vitest";
import { groupDocument, prepareDocument } from "../src/pipeline.ts";

const ROOT_PADDING = 40;
const THEME = `# narrow
## Styling & Spacing
### Root
Padding: ${ROOT_PADDING}
Padding narrow: 8
Max width: 4000
## Text Styles
Heading 1
- Font size: 48
- Font size narrow: 24
`;
const MARKDOWN = "# Fully customizable\n\nBody text under the heading.\n";

/** Every text run's font size in `list`, nested entries included. */
function runSizes(list: DisplayList): Set<number> {
  const sizes = new Set<number>();
  const visit = (entries: readonly DisplayEntry[]): void => {
    for (const entry of entries) {
      if (entry.type === "text") for (const run of entry.runs) sizes.add(run.font.size);
      if ("entries" in entry) visit(entry.entries as readonly DisplayEntry[]);
    }
  };
  visit(list.entries);
  return sizes;
}

async function prepared(theme: string) {
  const text = await createPretextMeasurer([]);
  const faces = { theme: parseTheme(theme), text, emojiFamily: () => "emoji", highlight: null };
  return prepareDocument(groupDocument(MARKDOWN, new RegexKit()), faces);
}

test("under 768px inside the wide root padding a page paints its twins; at 768px, its base", async () => {
  const doc = await prepared(THEME);
  const pageWidth = (inside: number): number => inside + 2 * ROOT_PADDING;

  const narrow = doc.render(pageWidth(767)).list;
  expect(narrow.padding).toEqual({ top: 8, right: 8, bottom: 8, left: 8 });
  // Laid out inside the narrow root padding: the view's width less 8 a side.
  expect(narrow.width).toBe(pageWidth(767) - 16);
  expect(runSizes(narrow)).toContain(24);
  expect(runSizes(narrow)).not.toContain(48);

  const wide = doc.render(pageWidth(768)).list;
  expect(wide.padding).toEqual({ top: 40, right: 40, bottom: 40, left: 40 });
  expect(wide.width).toBe(768);
  expect(runSizes(wide)).toContain(48);
  expect(runSizes(wide)).not.toContain(24);

  // Back under the breakpoint: the narrow band, built once, lays out again.
  expect(runSizes(doc.render(pageWidth(500)).list)).toContain(24);
});

test("a theme with no twin paints the same at either side of the breakpoint", async () => {
  const doc = await prepared(THEME.replace(/.* narrow: .*\n/g, ""));
  const narrow = doc.render(767 + 2 * ROOT_PADDING).list;
  expect(narrow.padding.left).toBe(ROOT_PADDING);
  expect(runSizes(narrow)).toContain(48);
});
