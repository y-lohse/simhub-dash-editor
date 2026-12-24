// Where an added item goes: docs/decisions/0018-adding-items.md.
import { containerOf, itemAtPath, SCREEN } from '../model/containers';
import type { Item } from '../model/dashboard';
import { isLocked } from '../model/item-lock';
import { IDENTITY, type Matrix } from '../renderer/geometry';
import type { ItemOutline } from '../renderer/item-outlines';
import { contentsMatrix } from '../renderer/kept-places';
import { currentContainer } from './item-selection';

export interface AddTarget {
  /** The container's path, `SCREEN` for the screen itself. */
  readonly container: string;
  /** From the coordinates of what is in it to dashboard pixels. */
  readonly matrix: Matrix;
  /** The name of the locked container the user is in, which gets nothing; null without one. */
  readonly locked: string | null;
}

/**
 * The container the user is in, or with a lock on it the closest one out that has none. A group
 * that is not drawn cannot be placed in, so the screen takes its place.
 */
export function addTarget(
  items: readonly Item[],
  selected: readonly string[],
  outlines: readonly ItemOutline[],
): AddTarget {
  let container = currentContainer(selected);
  let locked: string | null = null;
  while (container !== SCREEN && isLocked(items, container)) {
    const name: unknown = itemAtPath(items, container)?.props['Name'];
    locked = typeof name === 'string' && name !== '' ? name : 'The container';
    container = containerOf(container);
  }
  const matrix = contentsMatrix(outlines, items, container);
  return matrix === null
    ? { container: SCREEN, matrix: IDENTITY, locked }
    : { container, matrix, locked };
}
