import { FILE_IDENTITY, ITEM_ID, SCREEN_IDENTITY, VARIABLE_IDENTITY } from '../dashboard';

const IDS: readonly unknown[] = [FILE_IDENTITY, ITEM_ID, SCREEN_IDENTITY, VARIABLE_IDENTITY];

/** A copy without the ids of files, items, screens and variables, to compare two imports of the same dashboard. */
export function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return value;
  return Object.fromEntries(
    Reflect.ownKeys(value)
      .filter((key) => !IDS.includes(key))
      .map((key): [string | symbol, unknown] => [key, withoutIds(Reflect.get(value, key))]),
  );
}
