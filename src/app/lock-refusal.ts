// Why a lock keeps an item as it is, and how `simdash` opens it: docs/decisions/0049-simdash-writes.md.
import { childItems, childPath, itemAtPath } from '../model/containers';
import type { Item } from '../model/dashboard';
import { hasOwnLock } from '../model/item-lock';
import { label } from './item-places';
import type { ScreenRef } from './shown-screen';

/** The locks to open before the item at `path` is free: its containers' and its own. */
function locksOn(items: readonly Item[], path: string): string[] {
  const steps = path.split('.');
  return steps
    .map((_, index) => steps.slice(0, index + 1).join('.'))
    .filter((each) => {
      const item = itemAtPath(items, each);
      return item !== undefined && hasOwnLock(item);
    });
}

function locksIn(items: readonly Item[], path: string): string[] {
  const item = itemAtPath(items, path);
  return (item === undefined ? [] : childItems(item)).flatMap((child, index) => {
    const at = childPath(path, index);
    return [...(hasOwnLock(child) ? [at] : []), ...locksIn(items, at)];
  });
}

/**
 * What to say of the items at `paths` of the screen `on`, which a lock on them, on a container or on
 * an item in them holds.
 */
export function lockRefusal(
  items: readonly Item[],
  paths: readonly string[],
  { widget, screenIndex }: { readonly widget: string | null } & Pick<ScreenRef, 'screenIndex'>,
): string {
  const named = (path: string) => {
    const item = itemAtPath(items, path);
    return `“${item === undefined ? '' : label(item)}” (${path})`;
  };
  const reasons = paths.map((path) => {
    const [outer] = locksOn(items, path);
    if (outer === path) return `${named(path)} is locked.`;
    if (outer !== undefined)
      return `${named(path)} is held by the lock of its container ${named(outer)}.`;
    const [inner] = locksIn(items, path);
    return inner === undefined
      ? `${named(path)} holds a locked item of an unsupported type, which only SimHub can unlock.`
      : `${named(path)} holds the locked item ${named(inner)}.`;
  });
  const locks = [
    ...new Set(
      paths.flatMap((path) => {
        const on = locksOn(items, path);
        return on.length ? on : locksIn(items, path);
      }),
    ),
  ];
  if (locks.length === 0) return reasons.join(' ');
  const unlock = {
    op: 'unlock',
    ...(widget === null ? {} : { widget }),
    ...(screenIndex === 0 ? {} : { screen: screenIndex }),
    items: locks,
  };
  return `${reasons.join(' ')} Ask the user before unlocking: ${JSON.stringify(unlock)}. Lock again afterwards.`;
}
