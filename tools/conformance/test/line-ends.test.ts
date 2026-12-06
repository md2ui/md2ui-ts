// The grouper reads CRLF and a lone CR as LF (md2ui ec017b4), so a document groups as its
// LF twin. Every corpus document, converted both ways, is grouped and compared; layout and
// boxes take the grouping tree and the theme, so equal trees give equal layouts and boxes.
// Runs only when MD2UI_FIXTURES names the fixtures.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { groupMarkdown } from "@md2ui/core";
import { expect, test } from "vitest";
import { readManifest } from "../src/manifest.ts";

const fixtures = env["MD2UI_FIXTURES"] ?? "";

test.skipIf(fixtures === "")(
  "every corpus document groups the same with CRLF and with a lone CR",
  () => {
    for (const doc of readManifest(fixtures).corpus) {
      const lf = readFileSync(join(fixtures, doc.input), "utf8").replaceAll("\r\n", "\n");
      const want = groupMarkdown(lf);
      for (const eol of ["\r\n", "\r"]) {
        expect(
          groupMarkdown(lf.replaceAll("\n", eol)),
          `${doc.doc} ${JSON.stringify(eol)}`,
        ).toEqual(want);
      }
    }
  },
  120_000,
);
