// Following an `#anchor`: the browser's own smooth scroll takes its heading to the top,
// at once for a reader who asked for less motion, whether the view scrolls itself or the
// page scrolls it (`height: auto`). Focus moves to the heading, as a followed in-page
// link takes it natively. A document replaced while the scroll is on its way does not stop
// it short: it ends at the heading's new place.
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { defineMd2uiView, type Md2uiViewElement } from "../src/index.ts";
import { MARKDOWN, THEME } from "./document.ts";
import { WARM_TIMEOUT_MS, warmPipelineWorker } from "./warm-worker.ts";

const AFTER = Array.from({ length: 30 }, (_, i) => `After ${i + 1}.`).join("\n\n");
/** The test document with room below its last heading, so the heading can reach the top. */
const LONG = `${MARKDOWN}\n${AFTER}\n`;
const HEADING = "The end";

const mounted: HTMLElement[] = [];

beforeAll(warmPipelineWorker, WARM_TIMEOUT_MS);

afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
  window.scrollTo(0, 0);
  vi.restoreAllMocks();
});

const frame = (): Promise<number> => new Promise(requestAnimationFrame);

function stubReducedMotion(reduce: boolean): void {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) =>
    query.includes("prefers-reduced-motion")
      ? ({ ...real(query), matches: reduce, media: query } as MediaQueryList)
      : real(query),
  );
}

const layerOf = (view: HTMLElement): HTMLElement[] =>
  [...(view.shadowRoot?.querySelectorAll(".layer > .chunk > *") ?? [])] as HTMLElement[];

const headingOf = (view: HTMLElement): HTMLElement | undefined =>
  layerOf(view).find((e) => e.localName === "h2" && e.textContent === HEADING);

const jump = (view: HTMLElement): HTMLElement => {
  const link = layerOf(view).find((e) => e.getAttribute("aria-label") === "Jump");
  if (link === undefined) throw new Error("no Jump link");
  return link;
};

/** A view `style`d, in `parent`, showing the long document once its layer is there. */
async function mount(
  style: string,
  parent: HTMLElement = document.body,
): Promise<Md2uiViewElement> {
  defineMd2uiView();
  const view = document.createElement("md2ui-view");
  view.style.cssText = style;
  view.themeText = THEME;
  view.markdown = LONG;
  parent.append(view);
  mounted.push(view);
  await vi.waitFor(() => expect(headingOf(view)).toBeDefined(), { timeout: 10_000 });
  return view;
}

/** How far the heading's top is from the top of `scroller`'s visible part. */
function offTop(view: HTMLElement, scroller: HTMLElement | null): number {
  const top = headingOf(view)?.getBoundingClientRect().top ?? Number.NaN;
  return top - (scroller === null ? 0 : scroller.getBoundingClientRect().top);
}

/**
 * The scroll offsets `read` gives, a frame apart, until the scroll has ended (`scrollend`)
 * and no scroll has come for ten frames since: a busy engine can hold a smooth scroll
 * still for a frame or two on its way.
 */
async function scrollPath(read: () => number): Promise<number[]> {
  let ended = false;
  let quiet = 0;
  const onScroll = (): void => {
    quiet = 0;
  };
  const onEnd = (): void => {
    ended = true;
  };
  window.addEventListener("scroll", onScroll, { capture: true });
  window.addEventListener("scrollend", onEnd, { capture: true });
  const path = [read()];
  try {
    for (let i = 0; i < 1200 && !(ended && quiet >= 10); i++) {
      await frame();
      quiet += 1;
      path.push(read());
    }
  } finally {
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("scrollend", onEnd, { capture: true });
  }
  return path;
}

test("an #anchor scrolls the view smoothly, its heading ending at the top", async () => {
  const view = await mount("display: block; width: 500px; height: 300px");
  jump(view).click();
  const path = await scrollPath(() => view.scrollTop);
  const end = path.at(-1) ?? 0;
  // Smooth: the scroll passes through offsets between where it was and where it ends.
  expect(path.some((y) => y > 0 && y < end)).toBe(true);
  expect(Math.abs(offTop(view, view))).toBeLessThan(2);
  // The content canvas was painted again on the way (its room around the visible part).
  const ink = view.shadowRoot?.querySelector<HTMLCanvasElement>("canvas.ink");
  const top = Number(/translate\([^,]+, ([-\d.]+)px\)/u.exec(ink?.style.transform ?? "")?.[1]);
  const height = Number.parseFloat(ink?.style.height ?? "NaN");
  expect(top).toBeLessThanOrEqual(view.scrollTop);
  expect(top + height).toBeGreaterThanOrEqual(view.scrollTop + view.clientHeight);
});

test("under reduced motion the jump is instant", async () => {
  stubReducedMotion(true);
  const view = await mount("display: block; width: 500px; height: 300px");
  jump(view).click();
  expect(view.scrollTop).toBeGreaterThan(0);
  expect(Math.abs(offTop(view, view))).toBeLessThan(2);
});

test("with height: auto the page scrolls smoothly to the heading", async () => {
  const view = await mount("display: block; width: 500px; height: auto");
  expect(document.documentElement.scrollHeight).toBeGreaterThan(innerHeight);
  jump(view).click();
  const path = await scrollPath(() => window.scrollY);
  const end = path.at(-1) ?? 0;
  expect(path.some((y) => y > 0 && y < end)).toBe(true);
  expect(view.scrollTop).toBe(0);
  expect(Math.abs(offTop(view, null))).toBeLessThan(2);
});

test("from the keyboard, the jump moves focus to the heading", async () => {
  const view = await mount("display: block; width: 500px; height: 300px");
  jump(view).focus();
  await userEvent.keyboard("{Enter}");
  await scrollPath(() => view.scrollTop);
  expect(Math.abs(offTop(view, view))).toBeLessThan(2);
  expect(view.shadowRoot?.activeElement).toBe(headingOf(view));
  // Focusable from script, as a skip link's target: never a Tab stop of its own.
  expect(headingOf(view)?.getAttribute("tabindex")).toBe("-1");
});

test("a document replaced during the scroll does not stop it short", async () => {
  const view = await mount("display: block; width: 500px; height: 300px");
  view.scrollTop = 60;
  await frame();
  jump(view).click();
  await frame();
  await frame();
  // Paragraphs above what is on screen, and above the heading: the heading moves down, and
  // scroll anchoring would set the scroll, which ends a smooth scroll where it is.
  const added = Array.from({ length: 6 }, (_, i) => `Added ${i + 1}.`).join("\n\n");
  view.markdown = LONG.replace("[Yes](agent:confirm)", `${added}\n\n[Yes](agent:confirm)`);
  await vi.waitFor(() =>
    expect(layerOf(view).some((e) => e.textContent === "Added 6.")).toBe(true),
  );
  await scrollPath(() => view.scrollTop);
  expect(Math.abs(offTop(view, view))).toBeLessThan(2);
});
