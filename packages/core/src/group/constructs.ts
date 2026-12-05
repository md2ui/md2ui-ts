// Link and image constructs, and the card bodies they become (md2ui:
// grouper_types._BracketConstruct / _CardSpec). Where one starts and ends is the link
// scanner's (`link-scan.ts`).
import { compile, type RegexKit } from "./py/re.ts";
import { isPySpace, strip } from "./py/str.ts";

/**
 * md2ui: `_BracketConstruct`. A `[label](url)` / `![alt](url)` span, or a bracket group
 * (`groups.ts`); indices are UTF-16.
 */
export interface BracketConstruct {
  /** Index of the opening `[` (or of `!` for an image). */
  readonly start: number;
  /** Index just past the closing `)`. */
  readonly end: number;
  readonly is_image: boolean;
  /** Raw text between the brackets. */
  readonly inner: string;
  /** Raw text between the parens; null for a bracket group, which has no destination. */
  readonly url: string | null;
  /** The whole construct, verbatim. */
  readonly raw: string;
}

// md2ui: _ROW_LABEL_RE, a one-line link label that lays itself out: a spaced ` ... ` spring
// between two words. py: re.compile(r"\S \.\.\. \S")
const ROW_LABEL_RE = compile(String.raw`\S \.\.\. \S`);
// md2ui: _ESCAPED_MARK_RE. An escaped mark is text, as on any line. py: re.compile(r"\\.")
const ESCAPED_MARK_RE = compile(String.raw`\\.`);

/**
 * md2ui: `_BracketConstruct.is_group_link`. A link alone on its lines, or a list
 * item's whole content, whose label holds two lines, blank lines between them or not,
 * or one line that lays itself out: a card of those lines, not a pill. A one-line label without layout stays a pill,
 * an image's alt is metadata, and a link wrapped inside a sentence is prose.
 *
 * A one-line label lays itself out when it holds a spaced ` ... ` spring: a pill is only
 * as wide as its words, so a spring can only mean a row. A ` - ` alone never makes a row:
 * names carry one (`[Amazon - Echo Show 11](…)`).
 *
 * The label is asked first, and the text around the link is read in place, out from the
 * link: on a line of many links each reads up to the one before it, not back to the line's
 * start.
 */
export function isGroupLink(kit: RegexKit, c: BracketConstruct, text: string): boolean {
  if (c.is_image) return false;
  const lines = c.inner.split("\n").filter((line) => strip(line) !== "").length;
  const row = lines === 1 && kit.re(ROW_LABEL_RE).test(kit.re(ESCAPED_MARK_RE).sub("", c.inner));
  return (lines >= 2 || row) && aloneBefore(text, c.start) && blankAfter(text, c.end);
}

/**
 * Whether only white space stands between the start of `at`'s line and `at`, with at most
 * one list marker in it followed by white space: an item's content is a line of its own.
 * md2ui: `_ALONE_BEFORE_RE`, `\s*(?:(?:[-*+]|\d+[.)])\s)?\s*` from the line's start.
 */
function aloneBefore(text: string, at: number): boolean {
  const blank = blankBack(text, at);
  if (blank === 0 || text[blank - 1] === "\n") return true;
  if (blank === at) return false; // a marker is followed by white space
  let marker = blank - 1;
  const mark = text[marker];
  if (mark === "." || mark === ")") {
    while (marker > 0 && DECIMAL.test(codePointBefore(text, marker))) {
      marker -= codePointBefore(text, marker).length;
    }
    if (marker === blank - 1) return false; // no digit before it
  } else if (mark !== "-" && mark !== "*" && mark !== "+") {
    return false;
  }
  const lineStart = blankBack(text, marker);
  return lineStart === 0 || text[lineStart - 1] === "\n";
}

/** Whether only white space follows `at` on its line (md2ui: `_BLANK_RE`). */
function blankAfter(text: string, at: number): boolean {
  let i = at;
  while (i < text.length && text[i] !== "\n" && isPySpace(text.charCodeAt(i))) i += 1;
  return i === text.length || text[i] === "\n";
}

/** Where the run of white space on `at`'s line that ends at `at` starts. */
function blankBack(text: string, at: number): number {
  let i = at;
  while (i > 0 && text[i - 1] !== "\n" && isPySpace(text.charCodeAt(i - 1))) i -= 1;
  return i;
}

// py: \d, a Unicode decimal digit
const DECIMAL = /^\p{Nd}$/u;

/** The code point that ends at `at`: a surrogate pair whole, a lone surrogate alone. */
function codePointBefore(text: string, at: number): string {
  const low = text.charCodeAt(at - 1);
  const high = text.charCodeAt(at - 2);
  const pair = low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff;
  return text.slice(pair ? at - 2 : at - 1, at);
}

/** md2ui: `_CardSpec`. A block-content construct pulled out of the source. */
export interface CardSpec {
  readonly is_image: boolean;
  /** Null: a bracket group, which has no destination. */
  readonly url: string | null;
  /** The body Markdown, already normalised. */
  readonly inner: string;
  /** The original construct, for the restore fallback. */
  readonly raw: string;
  /** A bracket group's first heading level, if it holds one. */
  readonly level: number | null;
}
