// The bento mosaics kept for a window drag (md2ui `LayoutGenerator._kept_mosaics`, plan
// F6). During a live resize the bento search is the layout's dearest step, so while a
// run's division count holds, a drag rebuilds the shape the last search chose for it and
// builds each cell once. The window lays out again without keeping once the drag
// settles, so a settled layout is always the search's.
//
// The memory belongs to its caller, one per document and theme (md2ui drops it with
// either), and holds shapes only: spans and nesting, never a built node.
import type { GroupNode } from "../group/node.ts";
import type { LayoutNode } from "./node.ts";

/**
 * md2ui `_mosaic_shape`: a mosaic part with no node in it. A cell is named by its index
 * in the run and its span; a row holds its bands with their spans; a col stacks its parts.
 */
export type MosaicShape =
  | { readonly kind: "cell"; readonly index: number; readonly span: number }
  | {
      readonly kind: "row";
      readonly bands: readonly (readonly [span: number, shape: MosaicShape])[];
    }
  | { readonly kind: "col"; readonly parts: readonly MosaicShape[] };

/** One run's kept mosaic: its cells, its division count `d` and the shape chosen at it. */
interface KeptMosaic {
  readonly cells: readonly GroupNode[];
  readonly d: number;
  readonly shape: MosaicShape;
}

/** What a `generate` call does with a `MosaicMemory` (md2ui `generate(keep_mosaic=...)`). */
export interface MosaicKeeping {
  /** Where every bento search leaves its mosaic. */
  readonly memory: MosaicMemory;
  /** md2ui `keep_mosaic`: a drag is under way, so a run whose `d` holds keeps its last mosaic. */
  readonly keep: boolean;
}

/** The last mosaic each bento run of one document chose; make one per document and theme. */
export class MosaicMemory {
  /** md2ui `_kept_mosaics`: by the run's first cell, a grouper node stable for the document's life. */
  private readonly runs = new Map<GroupNode, KeptMosaic>();
  /** md2ui `_kept_mosaic_state`: the bento level and stacking the mosaics were chosen under. */
  private state: string | null = null;
  private keptOne = false;

  /** md2ui `mosaic_kept`: the last `generate` laid out some run from a kept mosaic. */
  get kept(): boolean {
    return this.keptOne;
  }

  /**
   * Opens a `generate` under bento level `level` (`null`: bento off) and `Stack
   * sections` `packUnique`. Another state than the mosaics' would tile otherwise, so it
   * drops them all.
   */
  open(level: number | null, packUnique: boolean): void {
    this.keptOne = false;
    const state = `${level}/${packUnique}`;
    if (state !== this.state) {
      this.runs.clear();
      this.state = state;
    }
  }

  /** The shape last chosen for `cells` at `d` divisions, `null` for none. */
  recall(cells: readonly GroupNode[], d: number): MosaicShape | null {
    const kept = this.runs.get(cells[0] as GroupNode);
    if (kept === undefined || kept.d !== d || kept.cells.length !== cells.length) return null;
    return kept.cells.every((c, i) => c === cells[i]) ? kept.shape : null;
  }

  /** Leaves `shape`, chosen by the search for `cells` at `d` divisions. */
  record(cells: readonly GroupNode[], d: number, shape: MosaicShape): void {
    this.runs.set(cells[0] as GroupNode, { cells, d, shape });
  }

  /** Notes that this `generate` laid out a run from a kept mosaic. */
  markKept(): void {
    this.keptOne = true;
  }
}

/**
 * md2ui `_mosaic_shape`: a built mosaic `part` as a shape. `cellOf` names each built cell
 * by its index and span; any other part is a bento row (its ratios are its spans) or a
 * bento col.
 */
export function mosaicShape(
  part: LayoutNode,
  cellOf: ReadonlyMap<LayoutNode, readonly [index: number, span: number]>,
): MosaicShape {
  const cell = cellOf.get(part);
  if (cell !== undefined) return { kind: "cell", index: cell[0], span: cell[1] };
  if (part.type === "row") {
    return {
      kind: "row",
      bands: part.children.map((c, k) => [part.ratios[k] as number, mosaicShape(c, cellOf)]),
    };
  }
  return { kind: "col", parts: part.children.map((c) => mosaicShape(c, cellOf)) };
}

/** md2ui `_mosaic_cells`: every cell of `shape`, in document order. */
export function mosaicCells(shape: MosaicShape): Extract<MosaicShape, { kind: "cell" }>[] {
  switch (shape.kind) {
    case "cell":
      return [shape];
    case "row":
      return shape.bands.flatMap(([, band]) => mosaicCells(band));
    case "col":
      return shape.parts.flatMap(mosaicCells);
  }
}
