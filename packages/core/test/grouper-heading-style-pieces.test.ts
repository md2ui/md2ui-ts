// A `= #` line is cut, read and drawn as the same `#` line would be (md2ui 43e6929;
// md2ui's `tests/heading_style_line_tests.py`): the marker is consumed at Phase 2.16,
// before any cut, reading or peel, and Phase 6.18 gives the level to every piece of the
// line except a display's key.
import { expect, test } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";
import { paintMarkdown } from "./scene-kit.ts";

const leaves = (n: GroupNode): GroupNode[] =>
  n.children.length === 0 ? [n] : n.children.flatMap(leaves);

function noMarkerLeft(markdown: string): GroupNode[] {
  const found = leaves(groupDocument(markdown));
  expect(
    found.map((n) => n.content).filter((c) => c.includes("#")),
    markdown,
  ).toEqual([]);
  return found;
}

test("every piece of a cut line takes the level", () => {
  for (const cut of ["|", "-", "...", "+++", ":"]) {
    for (const [line, level] of [
      [`= ## A ${cut} B`, 2],
      [`- # A ${cut} B`, 1],
    ] as const) {
      const got = noMarkerLeft(line)
        .filter((n) => n.content)
        .map((n) => [n.content, n.atx_level]);
      expect(got, line).toEqual([
        ["A", level],
        ["B", level],
      ]);
    }
  }
});

test("a link on a heading-style line is a button", () => {
  for (const [line, level] of [
    ["= ## [Go](/x)", 2],
    ["- # [Link](/link)", 1],
  ] as const) {
    const [leaf, ...rest] = noMarkerLeft(line);
    expect(rest, line).toEqual([]);
    expect([leaf?.type, leaf?.atx_level], line).toEqual(["link", level]);
  }
});

test("an image or a control leaves no marker", () => {
  const [image] = noMarkerLeft("= ## ![](i.png)");
  expect([image?.type, image?.atx_level]).toEqual(["image", 2]);
  const task = noMarkerLeft("= ## [ ] Task");
  expect(task.map((n) => n.content)).toEqual(["[ ]", " Task"]);
  expect(task.map((n) => n.atx_level)).toEqual([2, 2]);
  const [slider] = noMarkerLeft("= ## [65%]");
  expect(slider?.drawing_element?.label).toBe("Slider 1");
});

test("a display reads the clean line; its key keeps the display's style", () => {
  const ring = groupDocument("= ## Done: 3/4").children[0] as GroupNode;
  expect(ring.datapoint_display).toBe("unit_ratio");
  expect(ring.datapoint_payload?.["unit"]).toBe("Done");
  const bar = groupDocument("= ## Progress: 60%").children[0] as GroupNode;
  expect(bar.datapoint_display).toBe("kv_percent_bar");
  const [key, value] = leaves(bar);
  expect([key?.type, key?.atx_level]).toEqual(["key", 0]);
  expect([value?.content, value?.atx_level]).toEqual(["60%", 2]);
});

test("a tier wrapper is kept as under a heading", () => {
  const [leaf, ...rest] = leaves(groupDocument("= ## ___Big___"));
  expect(rest).toEqual([]);
  expect([leaf?.content, leaf?.text_style, leaf?.atx_level]).toEqual(["___Big___", null, 2]);
});

// md2ui c6633f3 (heading_style_line_tests: test_an_id_is_a_jump_target_not_a_section)
test("an id on a heading-style line is a jump target, not a section", () => {
  const md = `[Go](#plans)\n\n${"Filler\n\n".repeat(30)}= ## Plans {#plans}`;
  const root = groupDocument(md);
  const plans = leaves(root).at(-1) as GroupNode;
  expect([plans.content, plans.atx_level, plans.heading_id]).toEqual(["Plans", 2, "plans"]);
  expect(
    [root, ...root.children].some((n) => n.heading_group),
    "no section",
  ).toBe(false);
  const { scene } = paintMarkdown(md, "", 900);
  expect(scene.anchors["plans"]).toBeGreaterThan(scene.height / 2);
  const styled = leaves(groupDocument("= ## Plans {#plans-1}"))[0] as GroupNode;
  expect([styled.content, styled.heading_id, styled.section_style_key]).toEqual([
    "Plans",
    "plans-1",
    null,
  ]);
});
