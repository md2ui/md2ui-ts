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

// The UTF-16 index `count` code points after `from`, capped at the end of `text`:
// md2ui's bound is in characters.
function advance(text: string, from: number, count: number): number {
  let i = from;
  for (let n = 0; n < count && i < text.length; n += 1) {
    i += (text.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
  }
  return Math.min(i, text.length);
}

/**
 * md2ui: `_scan_links`. Every TOP-LEVEL link / image construct in `text`. A balanced
 * scanner, since a label may hold brackets of its own (`[![](icon.svg)](/x)`); nested
 * constructs live inside the enclosing one's `inner`. Escaped characters are skipped,
 * and the destination must be a link's.
 *
 * Each `[` is tried in turn, and one that fails is given up for the next. Its label runs
 * to its matching `]` (`labelEnds`), under `MAX_CONSTRUCT_CHARS` code points from
 * the construct's start and within `MAX_CONSTRUCT_LINES` newlines; its destination is
 * walked to the matching `)`, under the same bound.
 */
export function scanLinks(kit: RegexKit, text: string): BracketConstruct[] {
  const out: BracketConstruct[] = [];
  const n = text.length;
  const { starts, closes, lines, points } = labelEnds(text);
  let i = 0;
  for (const open of starts) {
    if (open < i) continue; // inside the construct found last
    const isImage = text[open] === "!";
    const bracket = isImage ? open + 1 : open;
    // The bound is in code points from the construct's start; indices are UTF-16.
    const limit = (points.get(open) as number) + MAX_CONSTRUCT_CHARS;

    const j = closes.get(bracket);
    // "](" must be adjacent: a lone "[...]" is not a construct.
    if (
      j === undefined ||
      (points.get(j) as number) >= limit ||
      (lines.get(j) as number) - (lines.get(bracket) as number) > MAX_CONSTRUCT_LINES ||
      text[j + 1] !== "("
    ) {
      continue;
    }

    // Walk the URL, counting nested parens. A URL never spans lines. The bound is
    // reached at or past the same count of UTF-16 units: count code points only there.
    let end = Math.min(n, open + MAX_CONSTRUCT_CHARS);
    let counted = end === n;
    const within = (x: number): boolean => {
      if (x < end) return true;
      if (counted) return false;
      end = advance(text, open, MAX_CONSTRUCT_CHARS);
      counted = true;
      return x < end;
    };
    let k = j + 2;
    let pdepth = 1;
    while (within(k)) {
      const c = text[k];
      if (c === "\\") {
        k += 2;
        continue;
      }
      if (c === "\n") break;
      if (c === "(") {
        pdepth += 1;
      } else if (c === ")") {
        pdepth -= 1;
        if (pdepth === 0) break;
      }
      k += 1;
    }
    // py: LINK_DESTINATION_RE.fullmatch(text, j + 2, k) — the pattern has no anchors or
    // lookarounds, so matching the slice is the same question.
    if (
      pdepth !== 0 ||
      k >= n ||
      kit.re(LINK_DESTINATION_RE).fullmatch(text.slice(j + 2, k)) === null
    ) {
      continue;
    }

    out.push({
      start: open,
      end: k + 1,
      is_image: isImage,
      inner: text.slice(bracket + 1, j),
      url: text.slice(j + 2, k),
      raw: text.slice(open, k + 1),
    });
    i = k + 1;
  }
  return out;
}

/** Where constructs may start in a text, and where each label ends. */
interface LabelEnds {
  /** Every unescaped `[`, and every `!` before one, in order. */
  readonly starts: number[];
  /** Each unescaped `[` that closes, to its `]`. */
  readonly closes: Map<number, number>;
  /** For every bracket, the newlines before it. */
  readonly lines: Map<number, number>;
  /** For every start and `]`, its index in code points. */
  readonly points: Map<number, number>;
}

/**
 * md2ui: `_label_ends`. Where a construct may start and where each label ends, in one
 * pass.
 *
 * A `]` closes the nearest `[` still open, which is where a walk from that `[` counting
 * brackets would end. Escapes pair from the start of the text, and every walk
 * starts just past an unescaped character, so a walk pairs them the same way. An escape
 * is a backslash and the character after it. Time: O(N), space: O(N).
 */
function labelEnds(text: string): LabelEnds {
  const starts: number[] = [];
  const closes = new Map<number, number>();
  const lines = new Map<number, number>();
  const points = new Map<number, number>();
  const brackets: number[] = [];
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
    } else if (c === 0x21 /* ! */ && text.charCodeAt(at + 1) === 0x5b) {
      starts.push(at);
      points.set(at, at - pairs);
    }
  }
  return { starts, closes, lines, points };
}

/** Whether a surrogate pair, one code point, starts at `at`. */
function isPair(text: string, at: number): boolean {
  const high = text.charCodeAt(at);
  const low = text.charCodeAt(at + 1);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}
