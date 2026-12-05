// Array helpers that keep every element off the call stack. An argument spread
// (`xs.push(...ys)`, `Math.max(...ys)`) puts each element on the stack, which a Worker's
// smaller stack overflows on a large document, so anything the document sizes goes here.

/** `target.push(...items)`, in place. */
export function appendAll<T>(target: T[], items: readonly T[]): void {
  for (const item of items) target.push(item);
}

/** `target.unshift(...items)`, in place. */
export function prependAll<T>(target: T[], items: readonly T[]): void {
  const rest = target.splice(0, target.length);
  appendAll(target, items);
  appendAll(target, rest);
}

/** `Math.max(...values)`: `-Infinity` for none. */
export const maxOf = (values: readonly number[]): number =>
  values.reduce((top, v) => Math.max(top, v), Number.NEGATIVE_INFINITY);

/** `Math.min(...values)`: `Infinity` for none. */
export const minOf = (values: readonly number[]): number =>
  values.reduce((low, v) => Math.min(low, v), Number.POSITIVE_INFINITY);

/**
 * Python's `bisect_left(sorted, value, lo, hi)`: the first index in `[lo, hi)` whose value
 * is at least `value`, or `hi`. For integers, `firstAtLeast(xs, v + 1)` is `bisect_right`.
 */
export function firstAtLeast(
  sorted: readonly number[],
  value: number,
  lo = 0,
  hi = sorted.length,
): number {
  let a = lo;
  let b = hi;
  while (a < b) {
    const mid = (a + b) >>> 1;
    if ((sorted[mid] as number) < value) a = mid + 1;
    else b = mid;
  }
  return a;
}
