// The core, as a view runs it: Markdown grouped once per document; sized once
// per document, theme and measurer; laid out, placed and painted once per effective
// width. Host state is shown by the painted scene's `withStates`, never by a relayout.
//
// `Layout: Auto` (md2ui `session.build_scene`) is decided per document and width band:
// a band's first layout builds both arrangements and keeps the one leaving less of the
// page empty; every later width in that band builds one.
//
// Width: md2ui rebuilds only when `session.effective_width` moves. It clamps the asked
// width between the document's floor and the theme's `Max width`, and those two bounds
// are the only width thresholds the layout reports. Outside them the scene stands, and
// centring it inside a wider view is the painter's (C4 `centered`); between them every
// width is its own layout, as in md2ui.
//
// Band: a page under 768px (`WIDE_BREAKPOINT`) is laid out and painted with the theme's
// narrow twins (md2ui ADR-503, `band_theme`), measured inside the root padding the theme
// writes for wide pages, so a root `Padding narrow` never moves its own breakpoint. Each
// band is sized apart, with its own floor, cap and `Layout: Auto` choices; the narrow one
// is built at the first narrow page. A theme with no twin has one band.
//
// Drag: while the window is dragged (`render(width, true)`), a bento run whose division
// count holds keeps the mosaic its band's last search chose and builds only its cells
// (md2ui `build_scene(dragging=True)`). A scene built so is never final: the next
// `render` that is not dragging builds its width again, with the full search.
import type { GroupingNode, ResolvedTheme, TargetTable, TextMeasurer } from "@md2ui/contracts";
import {
  autoLayout,
  bakeLayout,
  type DocumentShape,
  documentShape,
  documentSizer,
  effectiveWidth,
  generate,
  groupMarkdown,
  type LayoutInput,
  type LoadedHighlighter,
  layoutInput,
  MosaicMemory,
  narrowTheme,
  type PaintedScene,
  paintScene,
  placeScene,
  RegexKit,
  type SizingOptions,
  sizingMeasurer,
  targetTable,
  WIDE_BREAKPOINT,
} from "@md2ui/core";

/** A document grouped from its Markdown: what depends on the text alone. */
export interface GroupedDocument {
  readonly grouping: GroupingNode;
  /** What each target reports, by ordinal (the core's target table). */
  readonly targets: TargetTable;
  /** The languages its code blocks name, for the highlighter to load first. */
  readonly languages: ReadonlySet<string>;
  /** Its structure, which tells an update with new values from a new page. */
  readonly shape: DocumentShape;
}

/**
 * md2ui's grouper over `markdown`; once per document. A view passes the same `kit`
 * for every document it shows, so text the last document held is not detected again.
 */
export function groupDocument(markdown: string, kit: RegexKit): GroupedDocument {
  const grouping = groupMarkdown(markdown, kit);
  const languages = new Set<string>();
  const visit = (node: GroupingNode): void => {
    if (node.type === "code_block" && node.code_language) languages.add(node.code_language);
    node.children.forEach(visit);
  };
  visit(grouping);
  return {
    grouping,
    targets: targetTable(grouping, kit),
    languages,
    shape: documentShape(grouping),
  };
}

/** What sizing and painting need beside the document. */
export interface Faces {
  readonly theme: ResolvedTheme;
  readonly text: TextMeasurer;
  readonly emojiFamily: SizingOptions["emojiFamily"];
  /** Loaded for the document's languages; null paints code in its text colour. */
  readonly highlight: LoadedHighlighter | null;
}

/** A grouped document under one theme and measurer. */
export interface PreparedDocument {
  /**
   * The scene for a view `width` CSS px wide, root padding included. The same object
   * comes back while the effective width does not move, unless it kept a mosaic for a
   * drag and this render is not `dragging`: the drag has settled, so it searches.
   */
  render(width: number, dragging?: boolean): PaintedScene;
}

/** A document sized under one theme: the theme of a width band. */
interface Band {
  /** The effective layout width for a view `width` CSS px wide, inside this theme's root padding. */
  at(width: number): number;
  /**
   * The scene laid out at effective width `at`; while `dragging`, from the mosaics this
   * band's last searches chose where they hold. `kept` says whether one was.
   */
  scene(at: number, dragging: boolean): { readonly scene: PaintedScene; readonly kept: boolean };
}

/** `grouping` sized under `theme`; once per document, theme and measurer. */
function sizeBand(
  grouping: GroupingNode,
  input: LayoutInput,
  theme: ResolvedTheme,
  faces: Faces,
): Band {
  const { text, emojiFamily, highlight } = faces;
  const options = { emojiFamily };
  const measurer = sizingMeasurer(input, theme, text, options);
  // One sizer for every width: its leaf-text cache is keyed by content.
  const sizer = documentSizer(input, theme, text, options);
  // The thresholds, measured once (md2ui memoizes the floor the same way):
  // effective(asked) = clamp(asked, effective(0), effective(∞)).
  const floor = effectiveWidth(input, theme, measurer, 0);
  const cap = effectiveWidth(input, theme, measurer, Number.POSITIVE_INFINITY);
  const { left, right } = theme.root.padding;
  // `Layout: Auto`'s choice, once per width band for this document's life.
  const auto = autoLayout(input, theme, measurer);
  // The bento mosaics a drag keeps, for this document under this theme.
  const memory = new MosaicMemory();
  return {
    at: (width) => Math.min(cap, Math.max(floor, width - left - right)),
    scene(at, dragging) {
      const { scene, kept } = auto.choose(at, (tiles, deciding) => {
        const keep = dragging && !deciding;
        const layout = generate(input, at, theme, measurer, tiles, { memory, keep });
        bakeLayout(layout, theme);
        return { scene: placeScene(sizer, layout, grouping, at), kept: memory.kept };
      });
      return { scene: paintScene(sizer, scene, grouping, highlight), kept };
    },
  };
}

/** `grouped` sized under `faces`; once per document, theme and measurer. */
export function prepareDocument(grouped: GroupedDocument, faces: Faces): PreparedDocument {
  const { theme } = faces;
  const { grouping } = grouped;
  const input = layoutInput(new RegexKit(), grouping);
  const wide = sizeBand(grouping, input, theme, faces);
  // The narrow band: `wide` itself for a theme with no twin; null until a narrow page.
  let narrow: Band | null = null;
  const { left, right } = theme.root.padding;
  const bandFor = (width: number): Band => {
    if (width - left - right >= WIDE_BREAKPOINT) return wide;
    if (narrow === null) {
      const twinned = narrowTheme(theme);
      narrow = twinned === theme ? wide : sizeBand(grouping, input, twinned, faces);
    }
    return narrow;
  };
  let last: {
    readonly band: Band;
    readonly at: number;
    readonly scene: PaintedScene;
    readonly kept: boolean;
  } | null = null;
  return {
    render(width, dragging = false) {
      const band = bandFor(width);
      const at = band.at(width);
      if (last?.band === band && last.at === at && (dragging || !last.kept)) return last.scene;
      const { scene, kept } = band.scene(at, dragging);
      last = { band, at, scene, kept };
      return scene;
    },
  };
}
