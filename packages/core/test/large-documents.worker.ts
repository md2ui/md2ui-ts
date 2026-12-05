// The worker side of large-documents.test.ts: the whole pipeline over a large document, on
// whatever stack the test gave this thread.
import { parentPort, workerData } from "node:worker_threads";
import { paintMarkdown } from "./scene-kit.ts";

const paragraph =
  "Lorem ipsum dolor sit amet, **consectetur** adipiscing elit, [link](https://x.example) sed do `code` eiusmod.\n\n";
const markdown = `# Big\n\n${paragraph.repeat(workerData.paragraphs)}`;

try {
  const { grouping, scene } = paintMarkdown(markdown);
  const [page] = grouping.children;
  parentPort?.postMessage({
    ok: true,
    blocks: page?.children.length,
    sections: scene.boxes.length,
  });
} catch (error) {
  parentPort?.postMessage({ ok: false, error: String(error) });
}
