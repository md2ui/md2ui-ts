// `finditer` for a bracket pattern, each start tried once per closing bracket (md2ui:
// pipeline/bracket_matches.py).
//
// A bracket pattern is one whose every match opens with a label `[^\]]*` after its `[`:
// a link `[label](url)`, an image `![alt](src)`, a linked picture `[![alt](src)](url)`.
// Searched whole, the regex engine tries every start, and from each one the label runs
// to the next `]`, or to the end of the text when none comes. A line of n unclosed `[` or
// `![` therefore cost n times its length.
//
// The label cannot hold a `]`, so it closes at the first `]` after its `[` and cannot
// close anywhere shorter; what follows depends on that `]` alone. Two starts of one shape
// whose labels close at the same `]` both match or both fail, so once one fails the
// others are skipped. Every start the engine would have matched is still tried, in the
// same order, with the same compiled regex: the matches are `finditer`'s, and each `]` is
// reached at most once a shape.

import type { CompiledPattern, Match } from "./py/re.ts";

/**
 * md2ui: `Openings`. Where a match may start, given the `[` that opens its label: each
 * start with its shape, leftmost first. Two shapes differ in what stands before the label.
 */
export type Openings = (text: string, label: number) => readonly (readonly [number, number])[];

/**
 * md2ui: `link_openings`. A link's label opens at its `[`, unless an image's `!` stands
 * before it (the pattern's `(?<!!)`).
 */
export const linkOpenings: Openings = (text, label) =>
  text[label - 1] === "!" ? [] : [[label, 0]];

/**
 * md2ui: `image_openings`. An image's label opens after `!` (shape 0); a linked
 * picture's, `[![`, after `[!` (shape 1), which the pattern tries first, one character
 * earlier.
 */
export const imageOpenings: Openings = (text, label) => {
  if (text[label - 1] !== "!") return [];
  return text[label - 2] === "["
    ? [
        [label - 2, 1],
        [label - 1, 0],
      ]
    : [[label - 1, 0]];
};

/**
 * md2ui: `bracket_matches`. `re.finditer(text)`, for a pattern every match of which
 * starts at one of `openings`. Time: O(C) label characters read, Space: O(M) matches.
 */
export function bracketMatches(re: CompiledPattern, text: string, openings: Openings): Match[] {
  const matches: Match[] = [];
  const failed: number[] = []; // by shape: the `]` its last failed start closed at
  let close = -1; // the first `]` at or after `label`
  let resume = 0; // where the next match may start, as in `finditer`
  for (let label = text.indexOf("["); label !== -1; label = text.indexOf("[", label + 1)) {
    if (close < label) {
      close = text.indexOf("]", label);
      if (close === -1) break; // no label closes from here on
    }
    for (const [start, shape] of openings(text, label)) {
      if (start < resume || failed[shape] === close) continue;
      const match = re.match(text, start);
      if (match === null) {
        failed[shape] = close;
      } else {
        matches.push(match);
        resume = match.end();
        break;
      }
    }
  }
  return matches;
}
