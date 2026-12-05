// A large document must group, lay out and paint on a small stack. A Worker's stack is smaller
// than the page's (Chromium: a document of about 7 MB overflowed it where the page took 10),
// and an argument spread (`xs.push(...ys)`, `Math.max(...ys)`) puts every element on the
// stack, so a stage that spreads a document-sized array throws `RangeError: Maximum call
// stack size exceeded`. This runs the pipeline in a `worker_threads` Worker with a small stack.
import { Worker } from "node:worker_threads";
import { expect, test } from "vitest";

const PARAGRAPHS = 10_000;
const STACK_MB = 0.3;

interface Outcome {
  readonly ok: boolean;
  readonly error?: string;
  readonly blocks?: number;
  readonly sections?: number;
}

const run = (): Promise<Outcome> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./large-documents.worker.ts", import.meta.url), {
      workerData: { paragraphs: PARAGRAPHS },
      resourceLimits: { stackSizeMb: STACK_MB },
    });
    worker.once("message", (outcome: Outcome) => {
      resolve(outcome);
      void worker.terminate();
    });
    worker.once("error", reject);
  });

test("a large document groups, lays out and paints on a small stack", async () => {
  const outcome = await run();
  expect(outcome.error).toBeUndefined();
  expect(outcome.ok).toBe(true);
  // The heading and every paragraph are the page's children.
  expect(outcome.blocks).toBe(PARAGRAPHS + 1);
  expect(outcome.sections).toBeGreaterThan(PARAGRAPHS);
}, 60_000);
