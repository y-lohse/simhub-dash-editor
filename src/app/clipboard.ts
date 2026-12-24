// What was copied, and pasting it where the user is, at the same place on screen.
import { insertCopies, widgetLoop, type Added } from '../model/copy-items';
import { childItems, containerOf, itemAtPath, SCREEN } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type Item, type ItemId } from '../model/dashboard';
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
 * A snapshot: later edits make new objects, so what was copied stays as it was, also when the
 * originals are changed or deleted.
 */
export interface Clipboard extends DrawnItems {
  /** The copied items' paths, all in one container, in file order. */
  readonly paths: readonly string[];
}

export type Pasted =
  | { readonly refusal: string }
  | (Added & {
      /** Why the pasted items are not where they were copied; null when they are. */
      readonly notice: string | null;
    });

/** The clipboard's items in front of everything in `container` of the `destination` screen. */
export function pasted(
  dashboardPackage: DashboardPackage,
  clipboard: Clipboard,
  destination: DrawnItems,
  container: string,
): Pasted {
  const originals = clipboard.paths.flatMap((path) => itemAtPath(clipboard.items, path) ?? []);
  const { screen, items } = destination;
  const loop = widgetLoop(dashboardPackage, screen.fileName, originals);
  if (loop !== null) {
    return {
      refusal: `A widget cannot contain itself, so “${loop}” cannot be pasted into “${screen.fileName}”.`,
    };
  }
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  const placed = keptOnScreen(clipboard, destination, container, holder?.[ITEM_ID]);
  const index = holder === undefined ? items.length : childItems(holder).length;
  const added = insertCopies(dashboardPackage, { ...screen, container, index }, placed.items);
  return { ...added, notice: placed.notice };
}

function keptOnScreen(
  clipboard: Clipboard,
  destination: DrawnItems,
  container: string,
  holderId: ItemId | undefined,
): { items: Item[]; notice: string | null } {
  const sourceContainer = containerOf(clipboard.paths[0] ?? SCREEN);
  const sourceHolder =
    sourceContainer === SCREEN ? undefined : itemAtPath(clipboard.items, sourceContainer);
  const sameHolder =
    sameScreen(clipboard.screen, destination.screen) && sourceHolder?.[ITEM_ID] === holderId;
  const written = clipboard.paths.flatMap((path) => itemAtPath(clipboard.items, path) ?? []);
  const from = contentsMatrix(clipboard.outlines, clipboard.items, sourceContainer);
  const to = contentsMatrix(destination.outlines, destination.items, container);
  // Back where they came from, they are written as they were.
  if (sameHolder && from !== null && to !== null && sameMatrix(from, to)) {
    return { items: written, notice: null };
  }
  if (to === null) {
    return {
      items: written,
      notice: 'The group is not drawn, so what was pasted may not be where it was.',
    };
  }
  const kept = keptPlaces(clipboard.outlines, clipboard.items, clipboard.paths, to);
  const notices = [
    layoutNotice(destination.items, container),
    ...formulaNotices(
      clipboard.items,
      kept.flatMap(({ formulas }) => formulas),
    ),
  ].filter((notice) => notice !== null);
  return {
    items: kept.map(({ item }) => item),
    notice: notices.length === 0 ? null : notices.join(' '),
  };
}

function layoutNotice(items: readonly Item[], container: string): string | null {
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  if (holder?.kind !== 'GroupItem') return null;
  const { left, top } = positionsSetByLayout(holder.props);
  if (!left && !top) return null;
  return `The group “${label(holder)}” lines up its items, so it places what was pasted.`;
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

function label(item: Item): string {
  return itemName(item) || itemType(item);
}

function sameMatrix(a: Matrix, b: Matrix): boolean {
  return (['a', 'b', 'c', 'd', 'e', 'f'] as const).every((key) => Math.abs(a[key] - b[key]) < 1e-6);
}
