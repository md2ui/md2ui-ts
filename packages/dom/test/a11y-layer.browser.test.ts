// The accessibility layer through updates: a pending link card makes every target it
// holds wait (md2ui `hit_region`), for the keyboard, the pointer, the cursor and
// `aria-disabled` alike, and nothing outside it; the layer's children follow the
// outline as items come, go and move, and a control that stays in place keeps focus. A
// link's control points where activation would open it, and nowhere when it refuses.
import type { Md2uiAction } from "@md2ui/contracts";
import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { linkOpening } from "../src/actions.ts";
import { defineMd2uiView, type Md2uiViewElement } from "../src/index.ts";
import { THEME } from "./document.ts";

const CARD = `[
Classic Smash ... [Like](agent:like)
Quantity: ➖ [1/9] ➕
](agent:product)

[Elsewhere](agent:other)
`;

const mounted: Md2uiViewElement[] = [];

afterEach(() => {
  for (const view of mounted.splice(0)) view.remove();
  vi.restoreAllMocks();
});

function mount(markdown: string): { view: Md2uiViewElement; actions: Md2uiAction[] } {
  defineMd2uiView({ worker: false });
  const view: Md2uiViewElement = document.createElement("md2ui-view");
  view.style.cssText = "width: 500px; height: 400px";
  view.themeText = THEME;
  view.markdown = markdown;
  const actions: Md2uiAction[] = [];
  view.addEventListener("md2ui-action", (e) => actions.push(e.detail));
  document.body.append(view);
  mounted.push(view);
  return { view, actions };
}

const shadow = (view: HTMLElement): ShadowRoot => {
  if (view.shadowRoot === null) throw new Error("no shadow root");
  return view.shadowRoot;
};

const children = (view: HTMLElement): Element[] => [
  ...(shadow(view).querySelector(".layer")?.children ?? []),
];

/** The layer's control whose label starts with `label`. */
function control(view: HTMLElement, label: string): HTMLElement {
  const el = children(view).find((e) => e.getAttribute("aria-label")?.startsWith(label));
  if (!(el instanceof HTMLElement)) throw new Error(`no control "${label}"`);
  return el;
}

/** A pointer event on the canvas at the centre of `label`'s control. */
function pointer(view: HTMLElement, label: string, type: "click" | "pointermove"): void {
  const box = control(view, label).getBoundingClientRect();
  const init = {
    bubbles: true,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  };
  shadow(view)
    .querySelector("canvas")
    ?.dispatchEvent(
      type === "click"
        ? new MouseEvent("click", init)
        : new PointerEvent("pointermove", { ...init, pointerType: "mouse" }),
    );
}

/** The cursor the view shows over `label`'s control. */
function cursorOver(view: HTMLElement, label: string): string {
  pointer(view, label, "pointermove");
  return shadow(view).querySelector("canvas")?.parentElement?.style.cursor ?? "";
}

const slugs = (actions: readonly Md2uiAction[]) =>
  actions.map((a) => (a.kind === "agent" ? a.slug : a.kind));

const disabled = (view: HTMLElement) =>
  ["Classic", "Like", "Quantity", "Elsewhere"].map((label) =>
    control(view, label).getAttribute("aria-disabled"),
  );

test("a pending link card makes every target inside it wait, and nothing else", async () => {
  const { view, actions } = mount(CARD);
  await vi.waitFor(() => expect(control(view, "Elsewhere")).toBeDefined(), { timeout: 10_000 });
  expect(disabled(view)).toEqual([null, null, null, null]);
  expect(cursorOver(view, "Like")).toBe("pointer");

  // From the keyboard: the card's own control.
  control(view, "Classic").click();
  expect(slugs(actions)).toEqual(["product"]);
  await vi.waitFor(() => expect(disabled(view)).toEqual(["true", "true", "true", null]));

  // The button and the count it holds wait, from the keyboard and from a tap.
  control(view, "Like").click();
  pointer(view, "Like", "click");
  const quantity = control(view, "Quantity");
  quantity.focus();
  quantity.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  quantity.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  pointer(view, "Quantity", "click");
  expect(slugs(actions)).toEqual(["product"]);
  expect(cursorOver(view, "Like")).toBe("");
  expect(cursorOver(view, "Quantity")).toBe("");

  // The target outside the card does not.
  expect(cursorOver(view, "Elsewhere")).toBe("pointer");
  control(view, "Elsewhere").click();
  expect(slugs(actions)).toEqual(["product", "other"]);
  await vi.waitFor(() => expect(disabled(view)).toEqual(["true", "true", "true", "true"]));
  // The layer has updated since the keys: the count was never moved.
  expect(control(view, "Quantity").getAttribute("aria-valuenow")).toBe("1");

  // Released, the card frees what it holds; the other press still waits.
  view.release([0]);
  await vi.waitFor(() => expect(disabled(view)).toEqual([null, null, null, "true"]));
  control(view, "Like").click();
  expect(slugs(actions)).toEqual(["product", "other", "like"]);
});

/** The layer's children as read: each control by its label, each item by its words. */
const reading = (view: HTMLElement): string[] =>
  children(view)
    .filter((e) => e.getAttribute("aria-hidden") !== "true")
    .map((e) => `${e.localName} ${e.getAttribute("aria-label") ?? e.textContent}`);

test("the layer follows the outline as items are added, removed and moved", async () => {
  const { view } = mount("# One\n\nalpha\n\n[Go](agent:go)\n\nbeta\n\n```\nlet x = 1\n```");
  const first = ["h1 One", "p alpha", "button Go", "p beta", "p let x = 1", "button Copy code"];
  await vi.waitFor(() => expect(reading(view)).toEqual(first), { timeout: 10_000 });

  view.markdown =
    "# One\n\nzero\n\nalpha\n\n[Go](agent:go)\n\nbeta\n\n```\nlet x = 1\n```\n\n[More](agent:more)";
  const added = [
    "h1 One",
    "p zero",
    "p alpha",
    "button Go",
    "p beta",
    "p let x = 1",
    "button Copy code",
    "button More",
  ];
  await vi.waitFor(() => expect(reading(view)).toEqual(added), { timeout: 10_000 });

  view.markdown = "alpha\n\n[Go](agent:go)";
  await vi.waitFor(() => expect(reading(view)).toEqual(["p alpha", "button Go"]), {
    timeout: 10_000,
  });

  // The code block moves ahead of the paragraph and the button: its copy control with it.
  view.markdown = "```\nlet x = 1\n```\n\nalpha\n\n[Go](agent:go)";
  const moved = ["p let x = 1", "button Copy code", "p alpha", "button Go"];
  await vi.waitFor(() => expect(reading(view)).toEqual(moved), { timeout: 10_000 });
});

test("a control keeps focus while the layer around it is added to, removed from and reordered", async () => {
  const { view } = mount("alpha\n\n[Go](agent:go)\n\nbeta\n\n```\nlet x = 1\n```");
  await vi.waitFor(() => expect(control(view, "Copy code")).toBeDefined(), { timeout: 10_000 });
  const go = control(view, "Go");
  go.focus();
  expect(shadow(view).activeElement).toBe(go);

  // A paragraph comes before it, the one after it goes, and the code block (its copy
  // control kept by content) moves from after it to before it.
  view.markdown = "zero\n\n```\nlet x = 1\n```\n\nalpha\n\n[Go](agent:go)";
  const after = ["p zero", "p let x = 1", "button Copy code", "p alpha", "button Go"];
  await vi.waitFor(() => expect(reading(view)).toEqual(after), { timeout: 10_000 });
  expect(control(view, "Go")).toBe(go);
  expect(shadow(view).activeElement).toBe(go);
});

test("a link's control leads where activation opens it, and a refused one nowhere", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const { view, actions } = mount(
    "[Run](javascript:alert(1))\n\n[Docs](https://ok.example/x)\n\n[Guide](/docs/a)\n\n[Jump](#end)\n\n# End",
  );
  await vi.waitFor(() => expect(control(view, "Jump")).toBeDefined(), { timeout: 10_000 });

  const run = control(view, "Run");
  expect(run.localName).toBe("a");
  expect(run.hasAttribute("href")).toBe(false);
  expect(run.getAttribute("role")).toBe("link");
  expect(run.getAttribute("aria-disabled")).toBeNull();
  for (const [label, href] of [
    ["Docs", "https://ok.example/x"],
    ["Guide", "/docs/a"],
  ] as const) {
    const el = control(view, label);
    expect(el.getAttribute("href")).toBe(linkOpening(href, location.href)?.url);
    expect(el.hasAttribute("role")).toBe(false);
  }
  expect(control(view, "Jump").getAttribute("href")).toBe("#end");

  // Each a Tab stop, and Enter reports the action; only the link it opens is opened.
  run.focus();
  expect(shadow(view).activeElement).toBe(run);
  await userEvent.keyboard("{Enter}");
  expect(actions.at(-1)).toMatchObject({ kind: "link", href: "javascript:alert(1)" });
  expect(open).not.toHaveBeenCalled();
  control(view, "Docs").focus();
  await userEvent.keyboard("{Enter}");
  expect(actions.at(-1)).toMatchObject({ kind: "link", href: "https://ok.example/x" });
  expect(open).toHaveBeenCalledExactlyOnceWith("https://ok.example/x", "_blank", "noopener");
  expect(actions).toHaveLength(2);
});
