// Edits that add, remove and move items: docs/decisions/0007-editing-the-open-dashboard.md.
import {
  childItems,
  childPath,
  isContainer,
  itemAtPath,
  itemsWithPaths,
  SCREEN,
  withChildItems,
} from './containers';
import type { DashboardPackage, Item } from './dashboard';
import { updateScreen } from './edit-dashboard';
import { asNewItem } from './item-identity';

/** A place among the items of a screen or of a container on it. */
export interface ItemPlace {
  readonly fileName: string;
  readonly screenIndex: number;
  /** The container's path, `SCREEN` for the screen itself. */
  readonly container: string;
  /**
   * How many of the container's items, as they are before the edit, come before it: 0 is behind all
   * of them, their number in front of all.
   */
  readonly index: number;
}

/**
 * The package with `items` at `place`, in their order. They become new items, also when they are
 * copies; the first one's path is `childPath(place.container, place.index)`.
 */
export function insertItems(
  dashboardPackage: DashboardPackage,
  place: ItemPlace,
  items: readonly Item[],
): DashboardPackage {
  return rewriteScreen(dashboardPackage, place.fileName, place.screenIndex, {
    removed: new Set(),
    inserted: { ...place, items: items.map(asNewItem) },
  });
}

/** The package without the items at `paths` of that screen and what they hold. */
export function removeItems(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  paths: readonly string[],
): DashboardPackage {
  return rewriteScreen(dashboardPackage, fileName, screenIndex, {
    removed: new Set(paths),
    inserted: null,
  });
}

/**
 * The package with the items at `paths` of that screen at the place `to`, next to each other in
 * file order. They stay the same items; one that is inside another of `paths` stays in it. Their
 * written positions stay as they are: `keptPlaces` in the renderer gives those that keep them where
 * they are on screen. Throws when `to` is inside one of them, see `isInside`.
 */
export function moveItems(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  paths: readonly string[],
  to: ItemPlace,
): DashboardPackage {
  const sameScreen = to.fileName === fileName && to.screenIndex === screenIndex;
  if (sameScreen && paths.some((path) => isInside(to.container, path))) {
    throw new Error('An item cannot be moved into itself');
  }
  const outermost = paths.filter(
    (path) => !paths.some((other) => other !== path && isInside(path, other)),
  );
  const removed = new Set(outermost);
  const items = itemsWithPaths(itemsOfScreen(dashboardPackage, fileName, screenIndex), SCREEN)
    .filter(({ path }) => removed.has(path))
    .map(({ item }) => item);
  const inserted = { ...to, items };
  if (sameScreen) {
    return rewriteScreen(dashboardPackage, fileName, screenIndex, { removed, inserted });
  }
  const without = removeItems(dashboardPackage, fileName, screenIndex, outermost);
  return rewriteScreen(without, to.fileName, to.screenIndex, { removed: new Set(), inserted });
}

/** Whether `path` is `container` or lies in it, at any depth. */
export function isInside(path: string, container: string): boolean {
  return path === container || path.startsWith(`${container}.`);
}

/** What changes on a screen, in paths and indices from before the change. */
interface Rewrite {
  readonly removed: ReadonlySet<string>;
  readonly inserted: {
    readonly container: string;
    readonly index: number;
    readonly items: readonly Item[];
  } | null;
}

function itemsOfScreen(
  { main, widgets }: DashboardPackage,
  fileName: string,
  screenIndex: number,
): Item[] {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  return file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
}

function rewriteScreen(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  rewrite: Rewrite,
): DashboardPackage {
  return updateScreen(dashboardPackage, fileName, screenIndex, (screen) => {
    const items = screen.Items ?? [];
    checkPlaces(items, rewrite);
    const updated = rewriteItems(items, SCREEN, rewrite);
    return updated === items ? screen : { ...screen, Items: updated };
  });
}

function checkPlaces(items: readonly Item[], { removed, inserted }: Rewrite): void {
  const missing = [...removed].filter((path) => itemAtPath(items, path) === undefined);
  if (missing.length > 0) throw new Error(`There is no item at ${missing.join(', ')}`);
  if (inserted === null) return;
  const { container, index } = inserted;
  let siblings = items;
  if (container !== SCREEN) {
    const holder = itemAtPath(items, container);
    if (holder === undefined || !isContainer(holder)) {
      throw new Error(`There is no container at ${container}`);
    }
    siblings = childItems(holder);
  }
  if (!Number.isInteger(index) || index < 0 || index > siblings.length) {
    throw new Error(`There is no place ${String(index)} among ${String(siblings.length)} items`);
  }
}

/**
 * One pass over the items as they were, so that no index shifts on the way; `items` itself when
 * nothing changes.
 */
function rewriteItems(items: Item[], container: string, rewrite: Rewrite): Item[] {
  const { removed, inserted } = rewrite;
  const insertedAt = (index: number) =>
    inserted?.container === container && inserted.index === index ? inserted.items : [];
  const updated = items.flatMap((item, index) => {
    const path = childPath(container, index);
    const kept = removed.has(path) ? [] : [rewriteContents(item, path, rewrite)];
    return [...insertedAt(index), ...kept];
  });
  updated.push(...insertedAt(items.length));
  const unchanged =
    updated.length === items.length && updated.every((item, index) => item === items[index]);
  return unchanged ? items : updated;
}

function rewriteContents(item: Item, path: string, rewrite: Rewrite): Item {
  if (!isContainer(item)) return item;
  const children = childItems(item);
  const updated = rewriteItems(children, path, rewrite);
  return updated === children ? item : withChildItems(item, updated);
}
