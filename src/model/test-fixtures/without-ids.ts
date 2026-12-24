import { ITEM_ID, SCREEN_IDENTITY } from '../dashboard';

/** A copy without the items' and screens' ids, to compare two imports of the same dashboard. */
export function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return value;
  return Object.fromEntries(
    Reflect.ownKeys(value)
      .filter((key) => key !== ITEM_ID && key !== SCREEN_IDENTITY)
      .map((key): [string | symbol, unknown] => [key, withoutIds(Reflect.get(value, key))]),
  );
}
