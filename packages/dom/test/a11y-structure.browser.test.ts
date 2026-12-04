// The accessibility layer's structure: tables, lists and choice groups are nested `div`s
// with ARIA roles, and a choice is one Tab stop (ARIA APG radio group) with the arrow keys
// moving between its options, as a native same-name radio group does.
import type { Md2uiAction } from "@md2ui/contracts";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { defineMd2uiView, type Md2uiViewElement } from "../src/index.ts";
import { THEME } from "./document.ts";

const mounted: Md2uiViewElement[] = [];

afterEach(() => {
  for (const view of mounted.splice(0)) view.remove();
});

function mount(markdown: string): { view: Md2uiViewElement; actions: Md2uiAction[] } {
  defineMd2uiView({ worker: false });
  const view: Md2uiViewElement = document.createElement("md2ui-view");
  view.style.cssText = "width: 500px; height: 600px";
  view.themeText = THEME;
  view.markdown = markdown;
  const actions: Md2uiAction[] = [];
  view.addEventListener("md2ui-action", (e) => actions.push(e.detail));
  document.body.append(view);
  mounted.push(view);
  return { view, actions };
}

const layerOf = (view: HTMLElement): HTMLElement => {
  const layer = view.shadowRoot?.querySelector<HTMLElement>(".layer");
  if (layer === null || layer === undefined) throw new Error("no layer");
  return layer;
};

/** The element labelled `label`, wherever it lies in the layer's structure. */
function control(view: HTMLElement, label: string): HTMLElement {
  const el = layerOf(view).querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (el === null) throw new Error(`no control "${label}"`);
  return el;
}

const ready = (view: HTMLElement, label: string) =>
  vi.waitFor(() => control(view, label), { timeout: 15_000 });

const focused = (view: HTMLElement): string | null =>
  view.shadowRoot?.activeElement?.getAttribute("aria-label") ?? null;

const SIZE = `_Size_
[S](agent:size?v=s&md2ui.choice=size) | *[M](agent:size?v=m&md2ui.choice=size)* | *[L](agent:size?v=l&md2ui.choice=size)*
`;

const stops = (view: HTMLElement, labels: string[]) =>
  labels.map((l) => control(view, l).getAttribute("tabindex"));

test("a table is a table of rows, column headers and cells", async () => {
  const { view } = mount("| Plan | Price |\n|---|---|\n| Basic | $5 |\n| Pro | $12 |\n");
  await vi.waitFor(() => expect(layerOf(view).querySelector('[role="table"]')).not.toBeNull(), {
    timeout: 15_000,
  });
  // The structure itself, which holds in every engine.
  const table = layerOf(view).querySelector('[role="table"]');
  expect(table?.querySelectorAll(':scope > [role="row"]')).toHaveLength(3);
  expect(
    [...(table?.querySelectorAll('[role="columnheader"]') ?? [])].map((e) => e.textContent),
  ).toEqual(["Plan", "Price"]);
  await expect.element(page.elementLocator(layerOf(view))).toMatchAriaInlineSnapshot(`
    - table:
      - row:
        - columnheader "Plan"
        - columnheader "Price"
      - row:
        - cell "Basic"
        - cell "$5"
      - row:
        - cell "Pro"
        - cell "$12"
  `);
});

test("a list is a list of list items; an ordered list stays one list", async () => {
  const { view } = mount("- Apples\n- Pears\n- Plums\n");
  await vi.waitFor(
    () => expect(layerOf(view).querySelectorAll('[role="listitem"]')).toHaveLength(3),
    {
      timeout: 15_000,
    },
  );
  expect(layerOf(view).querySelectorAll('[role="list"]')).toHaveLength(1);
  const ordered = mount("1. A\n2. B\n");
  await vi.waitFor(
    () => expect(layerOf(ordered.view).querySelectorAll('[role="listitem"]')).toHaveLength(2),
    { timeout: 15_000 },
  );
  expect(layerOf(ordered.view).querySelectorAll('[role="list"]')).toHaveLength(1);
});

test("a choice is a radio group named by the label before it, which is no paragraph", async () => {
  const { view } = mount(SIZE);
  await ready(view, "S");
  const group = layerOf(view).querySelector('[role="radiogroup"]');
  expect(group?.getAttribute("aria-label")).toBe("Size");
  expect(layerOf(view).querySelectorAll("p")).toHaveLength(0);
  await expect.element(page.elementLocator(layerOf(view))).toMatchAriaInlineSnapshot(`
    - radiogroup "Size":
      - radio "S" [checked]
      - radio "M"
      - radio "L"
  `);
});

test("a choice's options are one Tab stop: the chosen option, else the first", async () => {
  const none = `_Milk_\n*[Oat](agent:milk?v=o&md2ui.choice=milk)* | *[Soy](agent:milk?v=s&md2ui.choice=milk)* | *[Cow](agent:milk?v=c&md2ui.choice=milk)*\n`;
  const { view } = mount(`[Before](agent:before)\n\n${SIZE}\n${none}\n[After](agent:after)\n`);
  await ready(view, "After");
  expect(stops(view, ["S", "M", "L"])).toEqual([null, "-1", "-1"]);
  expect(control(view, "S").getAttribute("aria-checked")).toBe("true");
  // None chosen: the first is the stop.
  expect(stops(view, ["Oat", "Soy", "Cow"])).toEqual([null, "-1", "-1"]);
  expect(control(view, "Oat").getAttribute("aria-checked")).toBe("false");
});

// WebKit does not Tab to buttons by default (a macOS keyboard setting), so the real Tab
// walk runs in the other engines; the stops themselves are pinned above in all three.
test.skipIf(/^((?!chrome|chromium|firefox|android).)*safari/i.test(navigator.userAgent))(
  "Tab from a button lands on the chosen option and skips the group's other options",
  async () => {
    const none = `_Milk_\n*[Oat](agent:milk?v=o&md2ui.choice=milk)* | *[Soy](agent:milk?v=s&md2ui.choice=milk)*\n`;
    const { view } = mount(`[Before](agent:before)\n\n${SIZE}\n${none}\n[After](agent:after)\n`);
    await ready(view, "After");
    control(view, "Before").focus();
    await userEvent.tab();
    expect(focused(view)).toBe("S");
    await userEvent.tab();
    expect(focused(view)).toBe("Oat");
    await userEvent.tab();
    expect(focused(view)).toBe("After");
    await userEvent.tab({ shift: true });
    expect(focused(view)).toBe("Oat");
  },
);

test("arrows move focus round a choice without choosing; Space and Enter choose", async () => {
  const { view, actions } = mount(SIZE);
  await ready(view, "S");
  control(view, "S").focus();
  const arrow = async (key: string, to: string) => {
    await userEvent.keyboard(`{${key}}`);
    expect(focused(view)).toBe(to);
  };
  await arrow("ArrowRight", "M");
  await arrow("ArrowDown", "L");
  await arrow("ArrowRight", "S");
  await arrow("ArrowLeft", "L");
  await arrow("ArrowUp", "M");
  expect(actions).toEqual([]);
  expect(stops(view, ["S", "M", "L"])).toEqual([null, "-1", "-1"]);

  await userEvent.keyboard(" ");
  expect(actions).toHaveLength(1);
  expect(actions[0]).toMatchObject({ kind: "agent", slug: "size", checked: true });
  await vi.waitFor(() => expect(control(view, "M").getAttribute("aria-checked")).toBe("true"));
  expect(stops(view, ["S", "M", "L"])).toEqual(["-1", null, "-1"]);
  expect(control(view, "S").getAttribute("aria-checked")).toBe("false");

  await arrow("ArrowRight", "L");
  await userEvent.keyboard("{Enter}");
  expect(actions).toHaveLength(2);
  await vi.waitFor(() => expect(control(view, "L").getAttribute("aria-checked")).toBe("true"));
  expect(stops(view, ["S", "M", "L"])).toEqual(["-1", "-1", null]);
});

test("a focused option stays the same focused element when state changes", async () => {
  const { view } = mount(SIZE);
  await ready(view, "S");
  const m = control(view, "M");
  m.focus();
  control(view, "L").click();
  await vi.waitFor(() => expect(control(view, "L").getAttribute("aria-checked")).toBe("true"));
  expect(control(view, "M")).toBe(m);
  expect(view.shadowRoot?.activeElement).toBe(m);
});

test("a table cell's paragraph holds the painted words", async () => {
  const { view } = mount("| Plan | Price |\n|---|---|\n| Basic | $5 |\n");
  await vi.waitFor(
    () => {
      const cell = [...layerOf(view).querySelectorAll('[role="cell"]')].find((c) =>
        c.textContent?.includes("Basic"),
      );
      expect(cell?.querySelector(".words > span")).not.toBeNull();
      expect(cell?.textContent).toBe("Basic");
    },
    { timeout: 15_000 },
  );
});
