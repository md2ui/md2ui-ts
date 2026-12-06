// A long document's accessibility and text layer, which lies in contained chunks of 64
// items, each laid out and painted on its own. Pinned here: every paragraph is in the
// layer once, in order, and inside its chunk; the word pass comes in slices yet never
// leaves a span unfitted between tasks; find-in-page, a selection across a chunk boundary
// and the accessibility tree all still reach text in chunks far off screen (why the chunks
// are contained, not `content-visibility: auto`: Chromium leaves a skipped chunk out of its
// accessibility tree, and Firefox out of a selection's text); and a control that moves to
// another chunk keeps focus.
/// <reference types="@vitest/browser-playwright" />
import { afterEach, expect, test, vi } from "vitest";
import { cdp } from "vitest/browser";
import { defineMd2uiView, type Md2uiViewElement } from "../src/index.ts";
import { THEME } from "./document.ts";

const mounted: Md2uiViewElement[] = [];

afterEach(() => {
  for (const view of mounted.splice(0)) view.remove();
});

const N = 200;
const paragraphs = (n: number): string =>
  Array.from(
    { length: n },
    (_, i) => `Paragraph ${i} word${i} with [link ${i}](https://example.com/${i}).`,
  ).join("\n\n");

function create(): Md2uiViewElement {
  defineMd2uiView({ worker: false });
  const view: Md2uiViewElement = document.createElement("md2ui-view");
  view.style.cssText = "width: 500px; height: 400px";
  view.themeText = THEME;
  mounted.push(view);
  return view;
}

function mount(markdown: string): Md2uiViewElement {
  const view = create();
  view.markdown = markdown;
  document.body.append(view);
  return view;
}

const shadow = (view: HTMLElement): ShadowRoot => {
  if (view.shadowRoot === null) throw new Error("no shadow root");
  return view.shadowRoot;
};

const layerOf = (view: HTMLElement): HTMLElement => {
  const layer = shadow(view).querySelector<HTMLElement>(".layer");
  if (layer === null) throw new Error("no layer");
  return layer;
};

const chunks = (view: HTMLElement): HTMLElement[] => [
  ...layerOf(view).querySelectorAll<HTMLElement>(":scope > .chunk"),
];

const words = (view: HTMLElement): HTMLElement[] => [
  ...layerOf(view).querySelectorAll<HTMLElement>(".words > span"),
];

const fitted = (span: HTMLElement): boolean =>
  span.style.top !== "" && span.style.transform.includes("scaleX");

/** The paragraphs the layer holds, in document order. */
const paragraphElements = (view: HTMLElement): HTMLElement[] =>
  [...layerOf(view).querySelectorAll<HTMLElement>("p")].filter((p) => p.closest(".chunk") !== null);

/** The word pass is done: every `.words` element holds fitted spans, one for each paragraph. */
async function wordsDone(view: HTMLElement, count: number, timeout = 60_000): Promise<void> {
  await vi.waitFor(
    () => {
      expect(paragraphElements(view)).toHaveLength(count);
      const els = layerOf(view).querySelectorAll(".words");
      expect(els.length).toBe(count);
      const all = words(view);
      expect(all.length).toBeGreaterThan(0);
      expect(all.every(fitted)).toBe(true);
    },
    { timeout, interval: 100 },
  );
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

test("every paragraph is in the layer once, in order, inside a contained chunk", async () => {
  const view = mount(paragraphs(N));
  await wordsDone(view, N);

  const text = paragraphElements(view).map((p) => flat(p.textContent ?? ""));
  expect(text).toEqual(
    Array.from({ length: N }, (_, i) => `Paragraph ${i} word${i} with link ${i}.`),
  );

  const all = chunks(view);
  expect(all.length).toBeGreaterThan(1);
  for (const chunk of all) {
    expect(getComputedStyle(chunk).contentVisibility).not.toBe("auto");
    expect(getComputedStyle(chunk).contain).toMatch(/strict|paint/);
    const box = chunk.getBoundingClientRect();
    for (const item of chunk.children) {
      const rect = item.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(box.top - 1);
      expect(rect.bottom).toBeLessThanOrEqual(box.bottom + 1);
    }
  }
}, 90_000);

test("the word pass comes in slices and leaves no span unfitted between tasks", async () => {
  const view = create();
  document.body.append(view);
  const violations: string[] = [];
  let slices = 0;
  const observer = new MutationObserver((records) => {
    let added = false;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.matches(".words > span")) added = true;
        else if (node instanceof HTMLElement && node.querySelector(".words > span") !== null) {
          added = true;
        }
      }
    }
    if (added) slices += 1;
    for (const span of words(view)) {
      if (!fitted(span)) violations.push(flat(span.textContent ?? ""));
    }
  });
  observer.observe(layerOf(view), { subtree: true, childList: true });
  view.markdown = paragraphs(1000);
  await wordsDone(view, 1000);
  observer.disconnect();
  expect(violations).toEqual([]);
  expect(slices).toBeGreaterThan(1);
}, 90_000);

/** The layer's selection, where the engine reports a selection inside a shadow root. */
const selectionOf = (view: HTMLElement): Selection => {
  const root = shadow(view) as ShadowRoot & { getSelection?: () => Selection | null };
  const selection = root.getSelection?.() ?? document.getSelection();
  if (selection === null) throw new Error("no selection");
  return selection;
};

const isChromium = /chrome|chromium/i.test(navigator.userAgent);

/**
 * Whether the engine's `window.find` sees text in a shadow root at all: where it cannot,
 * there is no find-in-page behaviour of the layer to pin.
 */
function findsInShadow(): boolean {
  const host = document.createElement("div");
  host.attachShadow({ mode: "open" }).innerHTML = "<div>zzfindme</div>";
  document.body.append(host);
  try {
    return (window as unknown as { find(s: string): boolean }).find("zzfindme");
  } finally {
    host.remove();
    document.getSelection()?.removeAllRanges();
  }
}

test.skipIf(!findsInShadow())(
  "find-in-page reaches a word in a chunk far from the viewport",
  async () => {
    const view = mount(paragraphs(N));
    await wordsDone(view, N);
    const found = (window as unknown as { find(s: string): boolean }).find("word197");
    expect(found).toBe(true);
    const selection = selectionOf(view);
    const anchor = selection.anchorNode;
    expect(
      (anchor !== null && shadow(view).contains(anchor)) || selection.toString() === "word197",
    ).toBe(true);
  },
  90_000,
);

/** The first and last text nodes under `el`. */
function textEnds(el: Element): { first: Text; last: Text } {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let first: Text | null = null;
  let last: Text | null = null;
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    first ??= n as Text;
    last = n as Text;
  }
  if (first === null || last === null) throw new Error("no text");
  return { first, last };
}

test("a selection across a chunk boundary, both ends off screen, holds both paragraphs", async () => {
  const view = mount(paragraphs(N));
  await wordsDone(view, N);
  const [first, second] = chunks(view);
  const from = first?.querySelectorAll<HTMLElement>("p");
  const to = second?.querySelector<HTMLElement>("p");
  const a = from?.[from.length - 1];
  if (a === undefined || to === null || to === undefined) throw new Error("no paragraphs");
  expect(a.getBoundingClientRect().top).toBeGreaterThan(view.getBoundingClientRect().bottom);

  const selection = selectionOf(view);
  const start = textEnds(a).first;
  const end = textEnds(to).last;
  selection.setBaseAndExtent(start, 0, end, end.length);
  const selected = flat(selection.toString());
  const left = flat(a.textContent ?? "");
  const right = flat(to.textContent ?? "");
  expect(selected).toContain(left);
  expect(selected).toContain(right);
  expect(selected.indexOf(left)).toBeLessThan(selected.indexOf(right));
}, 90_000);

interface AxNode {
  role?: { value: string };
  name?: { value: string };
  ignored?: boolean;
}

// Chromium only: no API reads Firefox's or WebKit's own accessibility tree.
test.skipIf(!isChromium)(
  "the accessibility tree holds the chunks far off screen",
  async () => {
    const view = mount(paragraphs(N));
    await wordsDone(view, N);
    const session = cdp();
    await session.send("Accessibility.enable");
    // The tests run in an iframe of the runner's page: read the tree of the frame that holds the view.
    const { frameTree } = (await session.send("Page.getFrameTree")) as {
      frameTree: { frame: { id: string }; childFrames?: { frame: { id: string; url: string } }[] };
    };
    const nodes: AxNode[] = [];
    for (const child of frameTree.childFrames ?? []) {
      const tree = (await session.send("Accessibility.getFullAXTree", {
        frameId: child.frame.id,
      })) as { nodes: AxNode[] };
      nodes.push(...tree.nodes);
    }
    const has = (role: string, name: string) =>
      nodes.some(
        (n) => n.ignored !== true && n.role?.value === role && String(n.name?.value).includes(name),
      );
    expect(nodes.some((n) => String(n.name?.value).includes("Paragraph 199"))).toBe(true);
    expect(has("link", "link 199")).toBe(true);
  },
  90_000,
);

test("a control that moves to another chunk keeps focus", async () => {
  const plain = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => `Plain ${from + i} text`).join("\n\n");
  const keep = "[Keep](https://example.com/keep)";
  const view = mount(`${plain(64)}\n\n${keep}\n\n${plain(2, 100)}`);
  const control = () => {
    const el = layerOf(view).querySelector<HTMLElement>('[aria-label="Keep"]');
    if (el === null) throw new Error("no Keep");
    return el;
  };
  const chunkIndex = (el: HTMLElement) => chunks(view).indexOf(el.closest(".chunk") as HTMLElement);
  await vi.waitFor(() => expect(control()).toBeDefined(), { timeout: 30_000 });
  const before = chunkIndex(control());
  expect(before).toBe(1);
  control().focus();
  expect(shadow(view).activeElement).toBe(control());

  view.markdown = `${plain(63, 1)}\n\n${keep}\n\n${plain(2, 100)}`;
  await vi.waitFor(() => expect(chunkIndex(control())).not.toBe(before), { timeout: 30_000 });
  expect(shadow(view).activeElement?.getAttribute("aria-label")).toBe("Keep");
}, 90_000);

test("on a page that is never idle, the word pass still completes", async () => {
  // Every frame runs past its budget, so the browser never has an idle period to offer.
  let busy = true;
  const spin = (): void => {
    const end = performance.now() + 24;
    while (performance.now() < end) {
      // keep the main thread busy
    }
    if (busy) requestAnimationFrame(spin);
  };
  requestAnimationFrame(spin);
  try {
    const view = mount(paragraphs(40));
    await wordsDone(view, 40, 10_000);
  } finally {
    busy = false;
  }
});
