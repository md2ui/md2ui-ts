// A view whose session cannot open (its chunk fails to load, or `createSession` throws)
// reports it once, as `md2ui-error {resource: "pipeline"}`, and stays empty. A document
// the pipeline throws on is reported once, as `md2ui-error {resource: "document"}`, and
// the view keeps showing the one before.
import { createFontFaces } from "@md2ui/text-pretext";
import { expect, test, vi } from "vitest";
import { createPictures } from "../src/pictures.ts";
import { pipelineThread } from "../src/sessions.ts";
import { createView } from "../src/view.ts";
import { MARKDOWN, THEME } from "./document.ts";

const props = {
  markdown: "",
  messageId: null,
  themeSrc: null,
  themeText: THEME,
  assetBase: null,
  fonts: [],
  disabled: false,
  streaming: false,
  motion: "auto",
} as const;

test("a session that cannot open is one pipeline error, and nothing unhandled", async () => {
  const unhandled: unknown[] = [];
  const onRejection = (event: PromiseRejectionEvent): void => {
    unhandled.push(event.reason);
  };
  window.addEventListener("unhandledrejection", onRejection);
  const host = document.createElement("div");
  host.style.cssText = "width: 500px; height: 300px";
  document.body.append(host);
  const errors: unknown[] = [];
  host.addEventListener("md2ui-error", (event) => errors.push((event as CustomEvent).detail));
  const view = createView(
    host,
    { ...props },
    () => Promise.reject(new Error("chunk failed")),
    createFontFaces(),
    createPictures(() => Promise.reject(new Error("no decode"))),
  );
  view.set("markdown", MARKDOWN);
  await vi.waitFor(() => expect(errors).toHaveLength(1));
  view.set("themeText", `${THEME}\n`);
  view.set("markdown", `${MARKDOWN}\n\nMore.`);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(errors).toEqual([{ resource: "pipeline", url: "", message: "Error: chunk failed" }]);
  expect(unhandled).toEqual([]);
  view.destroy();
  host.remove();
  window.removeEventListener("unhandledrejection", onRejection);
});

test("a document the pipeline throws on is one document error; the one before stays shown", async () => {
  const unhandled: unknown[] = [];
  const onRejection = (event: PromiseRejectionEvent): void => {
    unhandled.push(event.reason);
  };
  window.addEventListener("unhandledrejection", onRejection);
  const host = document.createElement("div");
  host.style.cssText = "width: 500px; height: 300px";
  document.body.append(host);
  const errors: unknown[] = [];
  host.addEventListener("md2ui-error", (event) => errors.push((event as CustomEvent).detail));
  const faces = createFontFaces();
  const thread = pipelineThread(false, faces);
  // A real session that throws, as grouping did on 10 MB in a Worker, on any Markdown
  // that names BOOM: the rejection the view gets from a Worker or from this thread.
  const open = async () => {
    const session = await thread.open();
    return {
      ...session,
      prepare: (markdown: string, width: number) =>
        markdown.includes("BOOM")
          ? Promise.reject(new RangeError("Maximum call stack size exceeded"))
          : session.prepare(markdown, width),
    };
  };
  const view = createView(host, { ...props }, open, faces, createPictures(thread.decode));
  const items = (): string[] =>
    [...(host.shadowRoot?.querySelectorAll(".layer > .chunk > *") ?? [])].map(
      (el) => el.textContent ?? "",
    );
  view.set("markdown", "# First\n\nShown.");
  await vi.waitFor(() => expect(items().join(" ")).toContain("First"), { timeout: 15_000 });
  const shown = items();

  view.set("markdown", "# BOOM\n\nNever shown.");
  await vi.waitFor(() => expect(errors).toHaveLength(1), { timeout: 15_000 });
  // The same document again (a theme change prepares it anew) is not reported twice.
  view.set("themeText", `${THEME}\n`);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(errors).toEqual([
    { resource: "document", url: "", message: "RangeError: Maximum call stack size exceeded" },
  ]);
  expect(items()).toEqual(shown);

  view.set("markdown", "# Next\n\nFine.");
  await vi.waitFor(() => expect(items().join(" ")).toContain("Next"), { timeout: 15_000 });
  expect(errors).toHaveLength(1);
  expect(unhandled).toEqual([]);
  view.destroy();
  host.remove();
  window.removeEventListener("unhandledrejection", onRejection);
});
