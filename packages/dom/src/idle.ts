// Deferrable work (ADR-007): image requests, releasing a replaced highlighter, the layer's
// words. Shared by the view and its pipeline session, which may run in a Worker.

/**
 * How long one slice of `whenIdleFor`'s work may run where the thread gives no idle
 * deadline: a fraction of a 60 Hz frame, so input and painting go between slices.
 */
const SLICE_MS = 8;

/**
 * How long deferred work waits for an idle period before it runs anyway: a page that is
 * never idle (a busy host, a running animation, a throttled frame) would otherwise
 * postpone the layer's words and the pictures for as long as it stays busy.
 */
const IDLE_TIMEOUT_MS = 50;

/**
 * Runs `work` when the thread is idle, or after `IDLE_TIMEOUT_MS` if it never is; soon,
 * where there is no idle callback (Safari, and every Worker).
 */
export function whenIdle(work: () => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => work(), { timeout: IDLE_TIMEOUT_MS });
  } else {
    setTimeout(work, 0);
  }
}

/**
 * Runs `work` when the thread is idle, or after `IDLE_TIMEOUT_MS` if it never is, with
 * `more()` saying whether this period has room left: work cut into slices does one, then
 * asks before the next. An idle period ends with `IdleDeadline.timeRemaining()`; a period
 * the timeout forced, or one where there is no idle callback, is `SLICE_MS` long.
 */
export function whenIdleFor(work: (more: () => boolean) => void): void {
  const slice = (): void => {
    const end = performance.now() + SLICE_MS;
    work(() => performance.now() < end);
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(
      (deadline) => {
        if (deadline.didTimeout) slice();
        else work(() => deadline.timeRemaining() > 0);
      },
      { timeout: IDLE_TIMEOUT_MS },
    );
  } else {
    setTimeout(slice, 0);
  }
}
