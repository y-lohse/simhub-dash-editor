// Items written into another container so that they stay where they are on screen, and what to say
// when they cannot.
import { containerOf, isGroup, itemAtPath, SCREEN } from '../model/containers';
import { ITEM_ID, type Item } from '../model/dashboard';
import { positionsSetByLayout } from '../model/group-layout';
import type { Matrix } from '../renderer/geometry';
import type { ItemOutline } from '../renderer/item-outlines';
import { contentsMatrix, keptPlaces, type PlaceFormula } from '../renderer/kept-places';
import { itemName, itemType } from './item-summary';
import { sameScreen, type ScreenRef } from './shown-screen';

/** A screen's items as written, with where they are drawn. */
export interface DrawnItems {
  readonly screen: ScreenRef;
  readonly items: readonly Item[];
  readonly outlines: readonly ItemOutline[];
}

/**
 * The items at `paths`, all in one container of `source`, as they are to be written in `container`
 * of the `destination` screen, and why they will not be where they were; `done` is what happens to
 * them, for that sentence.
 */
export function keptOnScreen(
  source: DrawnItems,
  paths: readonly string[],
  destination: DrawnItems,
  container: string,
  done: 'pasted' | 'moved',
): { items: Item[]; notice: string | null } {
  const holder = container === SCREEN ? undefined : itemAtPath(destination.items, container);
  const holderId = holder?.[ITEM_ID];
  const sourceContainer = containerOf(paths[0] ?? SCREEN);
  const sourceHolder =
    sourceContainer === SCREEN ? undefined : itemAtPath(source.items, sourceContainer);
  const sameHolder =
    sameScreen(source.screen, destination.screen) && sourceHolder?.[ITEM_ID] === holderId;
  const written = paths.flatMap((path) => itemAtPath(source.items, path) ?? []);
  const from = contentsMatrix(source.outlines, source.items, sourceContainer);
  const to = contentsMatrix(destination.outlines, destination.items, container);
  // Back where they came from, they are written as they were.
  if (sameHolder && from !== null && to !== null && sameMatrix(from, to)) {
    return { items: written, notice: null };
  }
  if (to === null) {
    return {
      items: written,
      notice: `The group is not drawn, so what was ${done} may not be where it was.`,
    };
  }
  const kept = keptAt(source, paths, to);
  return {
    items: kept.items,
    notice: joined([layoutNotice(destination.items, container, done), ...kept.notices]),
  };
}

/**
 * The items at `paths` of `source` as they are to be written where `to` takes their coordinates to
 * the dashboard's, and what to say of the formulas that will not keep them there.
 */
export function keptAt(
  source: DrawnItems,
  paths: readonly string[],
  to: Matrix,
): { items: Item[]; notices: string[] } {
  const kept = keptPlaces(source.outlines, source.items, paths, to);
  return {
    items: kept.map(({ item }) => item),
    notices: [
      ...formulaNotices(
        source.items,
        kept.flatMap(({ formulas }) => formulas),
      ),
      ...reshapedNotice(
        source.items,
        kept.flatMap(({ reshaped }) => reshaped),
      ),
    ],
  };
}

function reshapedNotice(items: readonly Item[], paths: readonly string[]): string[] {
  const names = paths
    .flatMap((path) => itemAtPath(items, path) ?? [])
    .map((item) => `“${label(item)}”`);
  if (names.length === 0) return [];
  const its = names.length === 1 ? 'it looks a little' : 'they look a little';
  return [`A slanted group stretched ${listed(names)}, so ${its} different now.`];
}

/** The sentences as one notice; null when there is none. */
export function joined(notices: readonly (string | null)[]): string | null {
  const said = notices.filter((notice) => notice !== null);
  return said.length === 0 ? null : said.join(' ');
}

function layoutNotice(
  items: readonly Item[],
  container: string,
  done: 'pasted' | 'moved',
): string | null {
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  if (holder === undefined || !isGroup(holder)) return null;
  const { left, top } = positionsSetByLayout(holder.props);
  if (!left && !top) return null;
  const kind = holder.kind === 'ButtonItem' ? 'button' : 'group';
  return `The ${kind} “${label(holder)}” lines up its items, so it places what was ${done}.`;
}

function formulaNotices(items: readonly Item[], formulas: readonly PlaceFormula[]): string[] {
  const paths = [...new Set(formulas.map(({ path }) => path))];
  return paths.map((path) => {
    const keys = formulas.filter((formula) => formula.path === path).map(({ key }) => key);
    const item = itemAtPath(items, path);
    const name = item === undefined ? 'an item' : `“${label(item)}”`;
    const set = keys.length === 1 ? 'A formula sets' : 'Formulas set';
    return `${set} ${listed(keys)} of ${name}, so it may not be where it was.`;
  });
}

function listed(words: readonly string[]): string {
  const last = words.at(-1) ?? '';
  return words.length < 2 ? last : `${words.slice(0, -1).join(', ')} and ${last}`;
}

/** What a notice calls the item. */
export function label(item: Item): string {
  return itemName(item) || itemType(item);
}

function sameMatrix(a: Matrix, b: Matrix): boolean {
  return (['a', 'b', 'c', 'd', 'e', 'f'] as const).every((key) => Math.abs(a[key] - b[key]) < 1e-6);
}
