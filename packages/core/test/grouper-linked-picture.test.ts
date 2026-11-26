// A linked picture stays on its line (md2ui 7d307b6; md2ui's `tests/image_row_tests.py`):
// `[![alt](src)](url)` groups as the same line without the link, and the picture is the
// IMAGE carrying `link_url`, as a link card holding one picture collapses to.
import { expect, test } from "vitest";
import { detectDataPoints } from "../src/group/detect/detector.ts";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const LINKED = "[![Logo](logo.png)](https://example.com/home)";

const walk = (n: GroupNode): GroupNode[] => [n, ...n.children.flatMap(walk)];

function picture(root: GroupNode): GroupNode {
  const images = walk(root).filter((n) => n.type === "image");
  expect(images).toHaveLength(1);
  return images[0] as GroupNode;
}

test("a linked picture keeps its line and its spring", () => {
  const root = groupDocument(`${LINKED} ... Try the samples`);
  const image = picture(root);
  const label = walk(root).find((n) => n.content === "Try the samples");
  expect(image.link_url).toBe("https://example.com/home");
  expect(image.content).toBe("![Logo](logo.png)");
  expect(image.source_line_id, "the label left the line").toBe(label?.source_line_id);
  expect(label?.authored_align).toBe("right");
});

test("a linked picture keeps its separator", () => {
  const root = groupDocument(`${LINKED} - md2ui`);
  const image = picture(root);
  const holder = walk(root).find((n) => n.children.includes(image));
  expect(holder?.separator_chars).toEqual(["-"]);
  expect(walk(root).some((n) => n.content.includes("- md2ui"))).toBe(false);
  expect(image.link_url).toBe("https://example.com/home");
});

test("a linked picture alone is a tapped picture, read as the plain one", () => {
  const plain = picture(groupDocument("![Logo](logo.png)")).data_points;
  expect(plain.length).toBeGreaterThan(0);
  for (const md of [LINKED, `### ${LINKED}`]) {
    const image = picture(groupDocument(md));
    expect(image.link_url, md).toBe("https://example.com/home");
    expect(image.content, md).toBe("![Logo](logo.png)");
    expect(image.data_points, md).toEqual(plain);
  }
});

test("the detector reads a linked picture as one IMAGE span", () => {
  const [image, ...rest] = detectDataPoints(LINKED);
  expect(rest).toEqual([]);
  expect(image).toMatchObject({ type: "image", matched: LINKED, start: 0, end: LINKED.length });
});
