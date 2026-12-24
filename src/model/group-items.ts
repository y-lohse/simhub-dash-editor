// Putting items into a new container, and taking them out of one again. What the items are to be
// written as, so that they stay where they are on screen, is given: see `src/app/grouping.ts`.
import { inFileOrder, insertCopies, type Added } from './copy-items';
import {
  childItems,
  childPath,
  containerOf,
  itemAtPath,
  itemsWithPaths,
  SCREEN,
} from './containers';
import { ITEM_ID, type DashboardPackage, type Item } from './dashboard';
import { updateItem } from './edit-dashboard';
import { moveItems, removeItems } from './edit-structure';
import type { Box } from './geometry';

interface OnScreen {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** An item's path, and what it is to be written as. */
export interface Rewritten {
  readonly path: string;
  readonly item: Item;
}

/** The smallest box in whole pixels that holds `box`. */
export function wholePixels({ left, top, width, height }: Box): Box {
  // The rounding errors of a turned box's corners must not add a pixel.
  const slack = 1e-6;
  const x = Math.floor(left + slack);
  const y = Math.floor(top + slack);
  return {
    left: x,
    top: y,
    width: Math.ceil(left + width - slack) - x,
    height: Math.ceil(top + height - slack) - y,
  };
}

/**
 * The package with `container`, under a free name, where the frontmost of `wrapped` was, holding
 * them in their file order. `wrapped` are all in the container `parent`; with none, `container`
 * goes in front of everything there.
 */
export function wrapItems(
  dashboardPackage: DashboardPackage,
  screen: OnScreen,
  parent: string,
  wrapped: readonly Rewritten[],
  container: Item,
): Added {
  const paths = inFileOrder(wrapped.map(({ path }) => path));
  const front = paths.at(-1);
  const holder = itemAtPath(itemsOn(dashboardPackage, screen), parent);
  const count =
    parent === SCREEN
      ? itemsOn(dashboardPackage, screen).length
      : holder === undefined
        ? 0
        : childItems(holder).length;
  const index = front === undefined ? count : indexOf(front) + 1;
  const written = rewrite(dashboardPackage, screen, wrapped);
  const { fileName, screenIndex } = screen;
  const inserted = insertCopies(written, { ...screen, container: parent, index }, [container]);
  const filled = moveItems(inserted.dashboardPackage, fileName, screenIndex, paths, {
    ...screen,
    container: childPath(parent, index),
    index: 0,
  });
  // The wrapped items were all behind it.
  return { dashboardPackage: filled, paths: [childPath(parent, index - paths.length)] };
}

/**
 * The package without the containers at `paths`, all in one container, each with what it held, as
 * `contents` has it, at its place.
 */
export function unwrapItems(
  dashboardPackage: DashboardPackage,
  screen: OnScreen,
  containers: readonly { readonly path: string; readonly contents: readonly Item[] }[],
): Added {
  const { fileName, screenIndex } = screen;
  // From the front, so that the places of those behind stay what they are.
  const after = [...containers]
    .sort((a, b) => indexOf(b.path) - indexOf(a.path))
    .reduce((current, { path, contents }) => {
      const children = contents.map((item, i) => ({ path: childPath(path, i), item }));
      const parent = containerOf(path);
      const index = indexOf(path);
      const moved = moveItems(
        rewrite(current, screen, children),
        fileName,
        screenIndex,
        children.map((child) => child.path),
        { ...screen, container: parent, index },
      );
      const emptied = childPath(parent, index + children.length);
      return removeItems(moved, fileName, screenIndex, [emptied]);
    }, dashboardPackage);

  const freed = new Set(
    containers.flatMap(({ contents }) => contents.map((item) => item[ITEM_ID])),
  );
  return {
    dashboardPackage: after,
    paths: itemsWithPaths(itemsOn(after, screen), SCREEN)
      .filter(({ item }) => freed.has(item[ITEM_ID]))
      .map(({ path }) => path),
  };
}

function rewrite(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: OnScreen,
  items: readonly Rewritten[],
): DashboardPackage {
  return items.reduce(
    (current, { path, item }) => updateItem(current, fileName, screenIndex, path, () => item),
    dashboardPackage,
  );
}

function itemsOn({ main, widgets }: DashboardPackage, { fileName, screenIndex }: OnScreen): Item[] {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  return file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
}

function indexOf(path: string): number {
  return Number(path.slice(path.lastIndexOf('.') + 1));
}
