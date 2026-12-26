// Copies of items: their names, the ids SimHub writes on them (docs/format/simhub-item-model.md,
// "Names and ids on items"), and the edits that add and take away items on the user's behalf.
import {
  childItems,
  childPath,
  containerOf,
  isContainer,
  itemAtPath,
  SCREEN,
  withChildItems,
} from './containers';
import type { DashboardFile, DashboardPackage, Item } from './dashboard';
import { insertItems, removeItems, type ItemPlace } from './edit-structure';
import { hasOwnLock, isLocked } from './item-lock';

/** A screen of the package. */
interface OnScreen {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** The package after an edit, and where the items it added are, in file order. */
export interface Added {
  readonly dashboardPackage: DashboardPackage;
  readonly paths: string[];
}

/** `paths`, all in one container, in file order. */
export function inFileOrder(paths: readonly string[]): string[] {
  const index = (path: string) => Number(path.slice(path.lastIndexOf('.') + 1));
  return [...paths].sort((a, b) => index(a) - index(b));
}

/**
 * The package with `items`, which may come from anywhere in it, at `place`, as other items: with
 * names that are free on that screen and new ids.
 */
export function insertCopies(
  dashboardPackage: DashboardPackage,
  place: ItemPlace,
  items: readonly Item[],
): Added {
  const copies = copiesFor(dashboardPackage, place, items);
  return {
    dashboardPackage: insertItems(dashboardPackage, place, copies),
    paths: copies.map((_, i) => childPath(place.container, place.index + i)),
  };
}

/** The package with a copy of each item at `paths`, all in one container, right in front of it. */
export function duplicateItems(
  dashboardPackage: DashboardPackage,
  screen: OnScreen,
  paths: readonly string[],
): Added {
  const items = itemsOn(dashboardPackage, screen);
  const ordered = inFileOrder(paths);
  const originals = ordered.map((path) => {
    const item = itemAtPath(items, path);
    if (item === undefined) throw new Error(`There is no item at ${path}`);
    return item;
  });
  const copies = copiesFor(dashboardPackage, screen, originals);
  const container = containerOf(ordered[0] ?? SCREEN);
  const indices = ordered.map((path) => Number(path.slice(path.lastIndexOf('.') + 1)));
  // From the front, so that the places behind stay where they are.
  const added = copies.reduceRight((current, copy, i) => {
    const index = (indices[i] ?? 0) + 1;
    return insertItems(current, { ...screen, container, index }, [copy]);
  }, dashboardPackage);
  return {
    dashboardPackage: added,
    paths: indices.map((index, i) => childPath(container, index + i + 1)),
  };
}

/**
 * Which of `paths` may be taken away, and which may not: locked items, themselves or through a
 * container, and containers holding a locked item.
 */
export function splitByLock(
  items: readonly Item[],
  paths: readonly string[],
): { free: string[]; locked: string[] } {
  const stays = (path: string) => {
    const item = itemAtPath(items, path);
    return isLocked(items, path) || (item !== undefined && holdsLock(item));
  };
  return {
    free: paths.filter((path) => !stays(path)),
    locked: paths.filter(stays),
  };
}

export function deleteItems(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: OnScreen,
  paths: readonly string[],
): DashboardPackage {
  return paths.length === 0
    ? dashboardPackage
    : removeItems(dashboardPackage, fileName, screenIndex, paths);
}

/**
 * The widget file that would contain itself with `items` put into the file `fileName`: the one they
 * show that is, or holds, that file. Null when there is none.
 */
export function widgetLoop(
  { main, widgets }: DashboardPackage,
  fileName: string,
  items: readonly Item[],
): string | null {
  // The dashboard's own file too: items pasted or moved into it must not lead back to it.
  const files = [...widgets, main];
  return shownWidgets(items).find((name) => widgetCycle(files, fileName, name) !== null) ?? null;
}

/**
 * The file names from `chosen` to `holder` when an item of the file `holder` showing `chosen` would
 * make `holder` contain itself, going through the widgets the `files` show, without regard to case;
 * null when it would not.
 */
export function widgetCycle(
  files: readonly DashboardFile[],
  holder: string,
  chosen: string,
): string[] | null {
  const target = holder.toLowerCase();
  const seen = new Set<DashboardFile>();
  const from = (name: string): string[] | null => {
    const key = name.toLowerCase();
    if (key === target) return [name];
    const file = files.find((candidate) => candidate.fileName.toLowerCase() === key);
    if (file === undefined || seen.has(file)) return null;
    seen.add(file);
    for (const screen of file.dashboard.Screens ?? []) {
      for (const next of shownWidgets(screen.Items ?? [])) {
        const rest = from(next);
        if (rest !== null) return [file.fileName, ...rest];
      }
    }
    return null;
  };
  return from(chosen);
}

/** The widget files the items show, at any depth. */
export function shownWidgets(items: readonly Item[]): string[] {
  return items.flatMap((item) =>
    everyProps(item).flatMap((props) => {
      const type = member(props, '$type');
      const name = member(props, 'FileName');
      return typeof type === 'string' &&
        type.includes('.WidgetItem,') &&
        typeof name === 'string' &&
        name !== ''
        ? [name]
        : [];
    }),
  );
}

/**
 * The SimHub objects of the item and of everything in it. The items of an unsupported container are
 * raw JSON, not model items.
 */
function everyProps(item: Item): object[] {
  const inside =
    item.kind === 'Opaque'
      ? rawChildren(item.props).flatMap(everyRawProps)
      : childItems(item).flatMap(everyProps);
  return [item.props, ...inside];
}

function everyRawProps(props: object): object[] {
  return [props, ...rawChildren(props).flatMap(everyRawProps)];
}

function rawChildren(props: object): object[] {
  const children = member(props, 'Childrens');
  return Array.isArray(children)
    ? children.filter((child): child is object => typeof child === 'object' && child !== null)
    : [];
}

function member(props: object, key: string): unknown {
  return Reflect.get(props, key);
}

function holdsLock(item: Item): boolean {
  if (item.kind === 'Opaque') {
    return rawChildren(item.props)
      .flatMap(everyRawProps)
      .some((props) => member(props, 'IsFreezed') === true);
  }
  return childItems(item).some((child) => hasOwnLock(child) || holdsLock(child));
}

function itemsOn({ main, widgets }: DashboardPackage, { fileName, screenIndex }: OnScreen): Item[] {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  return file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
}

/**
 * `items` renamed and with new ids, for the screen. Only their own names change: SimHub lets items
 * share a name.
 */
function copiesFor(
  dashboardPackage: DashboardPackage,
  screen: OnScreen,
  items: readonly Item[],
): Item[] {
  const taken = namesOn(dashboardPackage, screen);
  const renew = simHubIdRenewal(dashboardPackage, screen.fileName);

  return items.map((item) => {
    const copy = renew(item);
    const name = member(copy.props, 'Name');
    if (typeof name !== 'string' || name === '') return copy;
    const free = freeName(name, taken);
    taken.add(free);
    return free === name ? copy : withProps(copy, { Name: free });
  });
}

/**
 * Gives each copy of an item of the file `fileName` new values for the ids SimHub writes on it and
 * in it.
 */
export function simHubIdRenewal(
  { main, widgets }: DashboardPackage,
  fileName: string,
): (item: Item) => Item {
  const file = [main, ...widgets].find((candidate) => candidate.fileName === fileName);
  let lastSid = (file?.dashboard.Screens ?? [])
    .flatMap((each) => (each.Items ?? []).flatMap(everyProps))
    .reduce((highest, props) => {
      const sid = member(props, 'Sid');
      return typeof sid === 'number' ? Math.max(highest, sid) : highest;
    }, 0);
  const nextSid = () => ++lastSid;
  return (item) => withNewSimHubIds(item, nextSid);
}

/** The names of the screen's items, at any depth. */
export function namesOn(dashboardPackage: DashboardPackage, screen: OnScreen): Set<string> {
  return new Set(
    itemsOn(dashboardPackage, screen)
      .flatMap(everyProps)
      .map((props) => member(props, 'Name'))
      .filter((name) => typeof name === 'string'),
  );
}

/** `name` if it is not taken, else its next free number: "Text 1" gives "Text 2". */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const numbered = /^(.*[^\d\s])(\s*)\d+$/.exec(name);
  const base = numbered?.[1] ?? name;
  const gap = numbered?.[2] ?? ' ';
  // "Text" counts as the first of its numbers.
  let number = taken.has(base) ? 2 : 1;
  while (taken.has(`${base}${gap}${String(number)}`)) number += 1;
  return `${base}${gap}${String(number)}`;
}

/** For keys the item has, with values of the type they had. */
function withProps<I extends Item>(item: I, changes: object): I {
  return { ...item, props: { ...item.props, ...changes } };
}

function withNewSimHubIds(item: Item, nextSid: () => number): Item {
  const changes = newIds(item.props, nextSid);
  if (item.kind === 'Opaque') {
    const children = renewedRawChildren(item.props, nextSid);
    return withProps(item, { ...changes, ...children });
  }
  const renewed = withProps(item, changes);
  if (!isContainer(renewed) || renewed.props.Childrens === undefined) return renewed;
  return withChildItems(
    renewed,
    childItems(renewed).map((child) => withNewSimHubIds(child, nextSid)),
  );
}

function renewedRawChildren(props: object, nextSid: () => number): Record<string, unknown> {
  const children = member(props, 'Childrens');
  if (!Array.isArray(children)) return {};
  return {
    Childrens: children.map((child: unknown) =>
      typeof child === 'object' && child !== null
        ? { ...child, ...newIds(child, nextSid), ...renewedRawChildren(child, nextSid) }
        : child,
    ),
  };
}

const GUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

function newIds(props: object, nextSid: () => number): Record<string, string | number> {
  const changes: Record<string, string | number> = {};
  for (const key of ['WidgetUniqueInstanceId', 'Id']) {
    const value = member(props, key);
    if (typeof value === 'string' && GUID.test(value)) changes[key] = newGuid();
  }
  const sid = member(props, 'Sid');
  // 0 stands for none.
  if (typeof sid === 'number' && sid > 0) changes['Sid'] = nextSid();
  return changes;
}

/** A random GUID. It only has to differ from the others, so it need not be a secure one. */
export function newGuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (digit) => {
    const random = Math.floor(Math.random() * 16);
    // The variant of a random GUID is one of 8, 9, a and b.
    return (digit === 'x' ? random : (random & 3) | 8).toString(16);
  });
}
