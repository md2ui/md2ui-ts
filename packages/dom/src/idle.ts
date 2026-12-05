// Deferrable work (ADR-007): image requests, releasing a replaced highlighter, the layer's
// words. Shared by the view and its pipeline session, which may run in a Worker.

/**
 * How long one slice of `whenIdleFor`'s work may run where the thread gives no idle
 * deadline: a fraction of a 60 Hz frame, so input and painting go between slices.
 */
const SLICE_MS = 8;

/**
 * Runs `work` when the thread is idle; soon, where there is no idle callback (Safari,
 * and every Worker).
 */
export function whenIdle(work: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => work());
  else setTimeout(work, 0);
}

/**
 * Runs `work` when the thread is idle, with `more()` saying whether this idle period has
 * room left (`IdleDeadline.timeRemaining()`): work cut into slices does one, then asks
 * before the next. Where there is no idle callback, a period is `SLICE_MS` long.
 */
export function whenIdleFor(work: (more: () => boolean) => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback((deadline) => work(() => deadline.timeRemaining() > 0));
  } else {
    setTimeout(() => {
      const end = performance.now() + SLICE_MS;
      work(() => performance.now() < end);
    }, 0);
  }
}
