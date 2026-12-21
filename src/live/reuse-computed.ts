import type { Reused } from './live-state';

/**
 * Whether two computed values, or objects built from them, are drawn the same. Text, true/false
 * and colour text compare with `===`; numbers too, so 0 equals -0 (drawn alike) and NaN never
 * equals itself (a conversion never produces it). Brushes, sub-objects, items and lists compare by
 * structure.
 */
export function sameComputed(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((entry, i) => sameComputed(entry, b[i]))
    );
  }
  const entries = Object.entries(a);
  const other = new Map<string, unknown>(Object.entries(b));
  return (
    entries.length === other.size &&
    entries.every(([key, value]) => other.has(key) && sameComputed(value, other.get(key)))
  );
}

/**
 * `computed`, or last frame's object under `key` when it was computed from the same `source` and
 * is drawn the same, so that an unchanged frame is made of the same objects.
 */
export function reuse<T>(cache: Map<string, Reused<T>>, key: string, source: T, computed: T): T {
  if (computed === source) return computed;
  const last = cache.get(key);
  if (last?.source === source && sameComputed(last.computed, computed)) return last.computed;
  cache.set(key, { source, computed });
  return computed;
}
