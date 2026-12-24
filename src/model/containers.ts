// The items that hold items, and paths into them: file-order indices joined by `.` (`4.2`).
import type { ButtonItem, GroupItem, Item, Layer } from './dashboard';

/** The path of the screen, as a container. */
export const SCREEN = '';

/** An item that lays out its items in its own box, in coordinates relative to it. */
export type Group = GroupItem | ButtonItem;

type Container = Layer | Group;

export function isGroup(item: Item): item is Group {
  return item.kind === 'GroupItem' || item.kind === 'ButtonItem';
}

export function isContainer(item: Item): item is Container {
  return item.kind === 'Layer' || isGroup(item);
}

/** The items a container holds; none for another item (an unsupported one's stay raw JSON). */
export function childItems(item: Item): Item[] {
  return isContainer(item) ? (item.props.Childrens ?? []) : [];
}

export function withChildItems(item: Container, Childrens: Item[]): Container {
  // One branch per kind keeps each kind's own props type.
  switch (item.kind) {
    case 'Layer':
      return { ...item, props: { ...item.props, Childrens } };
    case 'GroupItem':
      return { ...item, props: { ...item.props, Childrens } };
    case 'ButtonItem':
      return { ...item, props: { ...item.props, Childrens } };
  }
}

export function itemAtPath(items: readonly Item[], path: string): Item | undefined {
  let found: Item | undefined;
  let level = items;
  for (const segment of path.split('.')) {
    found = level[Number(segment)];
    if (found === undefined) return undefined;
    level = childItems(found);
  }
  return found;
}

/** The path of what the item is in: a container or the screen. */
export function containerOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('.')));
}

export function childPath(container: string, index: number): string {
  return container === SCREEN ? String(index) : `${container}.${String(index)}`;
}

/** Every item in `container`, whose items are `items`, at any depth: each before its own items. */
export function itemsWithPaths(
  items: readonly Item[],
  container: string,
): { item: Item; path: string }[] {
  return items.flatMap((item, index) => {
    const path = childPath(container, index);
    return [{ item, path }, ...itemsWithPaths(childItems(item), path)];
  });
}
