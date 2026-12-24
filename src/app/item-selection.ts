import type { Item } from '../model/dashboard';
import { childItems } from './item-summary';
import { itemAtPath } from './problem-item';

/** A selection; a new object asks for its items to be revealed again. */
export interface ItemSelection {
  /**
   * At least one path (file-order indices joined by `.`), all in the same container. The last one is
   * the item chosen last, from which a range in the list starts.
   */
  readonly paths: readonly string[];
}

/** The path of the screen, as a container. */
export const SCREEN = '';

/** The path of what the item is in: a layer, a group or the screen. */
export function containerOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('.')));
}

/** The container the selected items are in, the screen when there are none. */
export function currentContainer(paths: readonly string[]): string {
  return containerOf(paths[0] ?? SCREEN);
}

/** The item directly in `container` that is, or holds, the item at `path`; null when none is. */
export function childHolding(container: string, path: string): string | null {
  const prefix = container === SCREEN ? '' : `${container}.`;
  if (!path.startsWith(prefix)) return null;
  const [index] = path.slice(prefix.length).split('.');
  return `${prefix}${index ?? ''}`;
}

/**
 * What a click on the item at `path` selects: the outermost item holding it, but no further out
 * than needed from `container`, the one the current selection is in.
 */
export function clickTarget(container: string, path: string): string {
  return childHolding(container, path) ?? clickTarget(containerOf(container), path);
}

/** `paths` with `path` added or taken out; `path` alone when it is in another container. */
export function toggled(paths: readonly string[], path: string): string[] {
  if (containerOf(path) !== currentContainer(paths)) return [path];
  return paths.includes(path) ? paths.filter((other) => other !== path) : [...paths, path];
}

/**
 * The items between the one chosen last and `path`; `path` alone when it is in another container.
 * The one chosen last stays so, for the next range.
 */
export function rangeTo(paths: readonly string[], path: string): string[] {
  const from = paths.at(-1);
  if (from === undefined || containerOf(from) !== containerOf(path)) return [path];
  const [first, last] = [indexOf(from), indexOf(path)].sort((a, b) => a - b);
  const others = siblingsOf(path, (last ?? 0) + 1)
    .slice(first)
    .filter((other) => other !== from);
  return [...others, from];
}

/** Every item in `container`. */
export function itemsIn(items: readonly Item[], container: string): string[] {
  if (container === SCREEN) return items.map((_, index) => String(index));
  const holder = itemAtPath(items, container);
  return holder === undefined
    ? []
    : childItems(holder).map((_, index) => `${container}.${String(index)}`);
}

export function samePaths(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((path, i) => path === b[i]);
}

function indexOf(path: string): number {
  return Number(path.slice(path.lastIndexOf('.') + 1));
}

/** The first `count` items in the container `path` is in. */
function siblingsOf(path: string, count: number): string[] {
  const prefix = path.slice(0, path.lastIndexOf('.') + 1);
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`);
}
