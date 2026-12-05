// The link and image scanner: where each `[label](url)` / `![alt](src)` construct in a
// text starts and ends (md2ui: grouper_link_scan). It finds the top-level constructs
// only; what each one becomes (flattened, carded or discarded) is `preprocess.ts`'.
import type { BracketConstruct } from "./constructs.ts";
import { compile, type RegexKit } from "./py/re.ts";
import { LINK_DESTINATION } from "./split/link-syntax.ts";

// A candidate that runs past either bound is abandoned. They were added so a stray `[`
// could not walk to the end of the document; the scan no longer walks, but they still
// decide what is a construct, so they hold exactly.
// md2ui: _MAX_CONSTRUCT_LINES, _MAX_CONSTRUCT_CHARS
const MAX_CONSTRUCT_LINES = 40;
const MAX_CONSTRUCT_CHARS = 4000;

// md2ui: LINK_DESTINATION_RE (grouper_types)
// py: re.compile(LINK_DESTINATION)
const LINK_DESTINATION_RE = compile(LINK_DESTINATION);

/**
 * A text to scan, with the tables of the text it was cut from (md2ui: `_scan_links`'
 * `tables` and `base`). The tables hold `text` at offset `base` when it was cut where no
 * escape spans the cut and no `[` follows it: a label (just past an unescaped `[`, up to
 * its `]`) or a group's body (from a line's start to its `]` line). Escapes then pair as
 * from the cut, and a pair of brackets or of parens both inside is matched as it would
 * be in `text` alone: whatever is open outside lies below it on the stack. A match at or
 * past the end is no match, so the tables hold as they stand, and a nest of labels or
 * groups is matched once, not once a level.
 */
export interface LinkSource {
  readonly text: string;
  readonly tables: LinkTables;
  /** Where `text` starts in the tables' text. */
  readonly base: number;
}

/** A text of its own, matched afresh. */
export function linkSource(text: string): LinkSource {
  return { text, tables: linkTables(text), base: 0 };
}

/**
 * md2ui: `_scan_links`. Every TOP-LEVEL link / image construct in `source.text`. A
 * balanced scanner, since a label may hold brackets of its own (`[![](icon.svg)](/x)`);
 * nested constructs live inside the enclosing one's `inner`. Escaped characters are
 * skipped, and the destination must be a link's.
 *
 * Each `[` is tried in turn, and one that fails is given up for the next. Its label runs
 * to its matching `]` and its destination to the matching `)` (`linkTables`), both
 * under `MAX_CONSTRUCT_CHARS` code points from the construct's start, and the label
 * within `MAX_CONSTRUCT_LINES` newlines.
 *
 * Time: O(N): the brackets and parens are matched in one pass, so a candidate costs
 * O(1) before the destination pattern reads its URL, and the scan jumps over each
 * construct it finds. Given a cut's tables, O(the candidates outside the constructs
 * found).
 */
export function scanLinks(kit: RegexKit, source: LinkSource): BracketConstruct[] {
  const { text, base } = source;
  const { starts, closes, parens, lines, points } = source.tables;
  const out: BracketConstruct[] = [];
  const end = base + text.length; // every offset below is one in the tables' text
  let x = firstAtLeast(starts, base, 0, starts.length);
  const last = firstAtLeast(starts, end, x, starts.length);
  while (x < last) {
    const open = starts[x] as number;
    x += 1;
    const isImage = text[open - base] === "!";
    const bracket = isImage ? open + 1 : open;
    // The bound is in code points from the construct's start; indices are UTF-16.
    const limit = (points.get(open) as number) + MAX_CONSTRUCT_CHARS;

    const j = closes.get(bracket);
    // "](" must be adjacent: a lone "[...]" is not a construct.
    if (
      j === undefined ||
      j + 1 >= end ||
      (points.get(j) as number) >= limit ||
      (lines.get(j) as number) - (lines.get(bracket) as number) > MAX_CONSTRUCT_LINES ||
      text[j + 1 - base] !== "("
    ) {
      continue;
    }

    // The URL runs to the ")" matching the "(", on the same line.
    const k = parens.get(j + 1);
    // py: LINK_DESTINATION_RE.fullmatch(text, j + 2, k) — the pattern has no anchors or
    // lookarounds, so matching the slice is the same question.
    if (
      k === undefined ||
      k >= end ||
      (points.get(k) as number) >= limit ||
      kit.re(LINK_DESTINATION_RE).fullmatch(text.slice(j + 2 - base, k - base)) === null
    ) {
      continue;
    }

    out.push({
      start: open - base,
      end: k + 1 - base,
      is_image: isImage,
      inner: text.slice(bracket + 1 - base, j - base),
      url: text.slice(j + 2 - base, k - base),
      raw: text.slice(open - base, k + 1 - base),
    });
    // Past the construct's own brackets, which its label's scan reads.
    if (x < last && (starts[x] as number) <= k) x = firstAtLeast(starts, k + 1, x, last);
  }
  return out;
}

/** The first index in `[lo, hi)` of sorted `xs` whose value is at least `value`. */
function firstAtLeast(xs: readonly number[], value: number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  while (a < b) {
    const mid = (a + b) >>> 1;
    if ((xs[mid] as number) < value) a = mid + 1;
    else b = mid;
  }
  return a;
}

/** Where constructs may start in a text, and where each label and destination ends. */
interface LinkTables {
  /** Every unescaped `[`, and every `!` before one, in order. */
  readonly starts: number[];
  /** Each unescaped `[` that closes, to its `]`. */
  readonly closes: Map<number, number>;
  /** Each unescaped `(` that closes on its own line, to its `)`. */
  readonly parens: Map<number, number>;
  /** For every bracket, the newlines before it. */
  readonly lines: Map<number, number>;
  /** For every start, `]` and `)`, its index in code points. */
  readonly points: Map<number, number>;
}

/**
 * md2ui: `_construct_ends`. Where a construct may start, where each label and
 * destination ends, in one pass.
 *
 * A `]` closes the nearest `[` still open, which is where a walk from that `[` counting
 * brackets would end; parens likewise, except that a newline ends every walk, so it
 * drops the `(` still open. Escapes pair from the start of the text, and every walk
 * starts just past an unescaped character, so a walk pairs them the same way. An escape
 * is a backslash and the character after it. Time: O(N), space: O(N).
 */
function linkTables(text: string): LinkTables {
  const starts: number[] = [];
  const closes = new Map<number, number>();
  const parens = new Map<number, number>();
  const lines = new Map<number, number>();
  const points = new Map<number, number>();
  const brackets: number[] = [];
  const openParens: number[] = [];
  let newlines = 0;
  let pairs = 0; // surrogate pairs before `at`: its code point index is `at - pairs`
  const n = text.length;
  for (let at = 0; at < n; at += 1) {
    const c = text.charCodeAt(at);
    if (isPair(text, at)) {
      at += 1;
      pairs += 1;
    } else if (c === 0x5c /* \ */) {
      // The escaped character, a whole pair too, which counts as one code point.
      at += 1;
      if (isPair(text, at)) {
        at += 1;
        pairs += 1;
      }
    } else if (c === 0x0a /* \n */) {
      newlines += 1;
      openParens.length = 0;
    } else if (c === 0x5b /* [ */) {
      starts.push(at);
      brackets.push(at);
      lines.set(at, newlines);
      points.set(at, at - pairs);
    } else if (c === 0x5d /* ] */) {
      lines.set(at, newlines);
      points.set(at, at - pairs);
      const opened = brackets.pop();
      if (opened !== undefined) closes.set(opened, at);
    } else if (c === 0x28 /* ( */) {
      openParens.push(at);
    } else if (c === 0x29 /* ) */) {
      points.set(at, at - pairs);
      const opened = openParens.pop();
      if (opened !== undefined) parens.set(opened, at);
    } else if (c === 0x21 /* ! */ && text.charCodeAt(at + 1) === 0x5b) {
      starts.push(at);
      points.set(at, at - pairs);
    }
  }
  return { starts, closes, parens, lines, points };
}

/** Whether a surrogate pair, one code point, starts at `at`. */
function isPair(text: string, at: number): boolean {
  const high = text.charCodeAt(at);
  const low = text.charCodeAt(at + 1);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}
