// What moving items writes, and what keeps them where they are: docs/decisions/0010-moving-items.md.
import {
  childItems,
  childPath,
  containerOf,
  isGroup,
  itemAtPath,
  SCREEN,
  type Group,
} from './containers';
import type { DashboardPackage, Item } from './dashboard';
import { updateItem } from './edit-dashboard';
import { positionsSetByLayout } from './group-layout';
import { isLocked } from './item-lock';
import { withSetting } from './item-settings';

export type PositionKey = 'Left' | 'Top';

const POSITION_KEYS: readonly PositionKey[] = ['Left', 'Top'];

/** One reason why moving cannot change some positions of an item. */
export type MoveBlock =
  | { readonly cause: 'lock'; readonly keys: readonly PositionKey[] }
  | { readonly cause: 'formula'; readonly keys: readonly PositionKey[] }
  | { readonly cause: 'group'; readonly keys: readonly PositionKey[]; readonly group: Group }
  | { readonly cause: 'position'; readonly keys: readonly PositionKey[] };

/**
 * Why the item at `path` of a screen with `items` cannot be moved. A formula counts in live mode
 * only. A layer has no position: apart from its lock, what is in it is asked instead.
 */
export function whyNotMovable(items: readonly Item[], path: string, live: boolean): MoveBlock[] {
  const item = itemAtPath(items, path);
  if (item === undefined) throw new Error('The move names a place the screen does not have');
  if (isLocked(items, path)) return [{ cause: 'lock', keys: POSITION_KEYS }];
  if (item.kind === 'Layer') return [];
  if (writtenPosition(item) === null) return [{ cause: 'position', keys: POSITION_KEYS }];
  const blocks: MoveBlock[] = [];
  const formulas = live ? POSITION_KEYS.filter((key) => hasFormula(item, key)) : [];
  if (formulas.length > 0) blocks.push({ cause: 'formula', keys: formulas });
  const container = containerOf(path);
  const holder = container === SCREEN ? undefined : itemAtPath(items, container);
  if (holder !== undefined && isGroup(holder)) {
    const set = positionsSetByLayout(holder.props);
    const keys = POSITION_KEYS.filter((key) => (key === 'Left' ? set.left : set.top));
    if (keys.length > 0) blocks.push({ cause: 'group', keys, group: holder });
  }
  return blocks;
}

/**
 * The items a move or a resize of the items at `paths` writes: themselves, and for a layer
 * everything in it, through layers in layers. A locked layer stays itself, to say so once.
 */
export function writtenItems(
  items: readonly Item[],
  paths: readonly string[],
): { item: Item; path: string }[] {
  return paths.flatMap((path) => {
    const item = itemAtPath(items, path);
    if (item === undefined) throw new Error('The edit names a place the screen does not have');
    if (item.kind !== 'Layer' || isLocked(items, path)) return [{ item, path }];
    return writtenItems(
      items,
      childItems(item).map((_, index) => childPath(path, index)),
    );
  });
}

/** An item a move writes, with the position the file had when the move started. */
export interface Mover {
  readonly path: string;
  readonly left: number;
  readonly top: number;
}

export interface BlockedItem {
  readonly path: string;
  readonly item: Item;
  readonly block: MoveBlock;
}

export interface MovePlan {
  readonly movers: readonly Mover[];
  /** Why positions cannot change; one blocked item blocks them for all. */
  readonly blocked: readonly BlockedItem[];
  readonly fixed: { readonly left: boolean; readonly top: boolean };
}

/**
 * What moving the items at `paths` of a screen with `items` moves: the items themselves, and for a
 * layer everything in it, through layers in layers. A group takes its children along by itself.
 */
export function planMove(
  items: readonly Item[],
  paths: readonly string[],
  live: boolean,
): MovePlan {
  const movers: Mover[] = [];
  const blocked: BlockedItem[] = [];
  for (const { item, path } of writtenItems(items, paths)) {
    blocked.push(...whyNotMovable(items, path, live).map((block) => ({ path, item, block })));
    const at = item.kind === 'Layer' ? null : writtenPosition(item);
    if (at !== null) movers.push({ path, ...at });
  }
  const fixed = (key: PositionKey) => blocked.some(({ block }) => block.keys.includes(key));
  return { movers, blocked, fixed: { left: fixed('Left'), top: fixed('Top') } };
}

/** How far a move goes, in the coordinates of the items' container. */
export interface Distance {
  readonly left: number;
  readonly top: number;
}

/** `distance` in whole pixels, with nothing in a fixed direction. */
export function allowed({ fixed }: MovePlan, distance: Distance): Distance {
  return {
    left: fixed.left ? 0 : Math.round(distance.left),
    top: fixed.top ? 0 : Math.round(distance.top),
  };
}

/** Where a mover is after `distance`, as `allowed` gives it; unmoved, it keeps its value exactly. */
export function movedPosition({ left, top }: Mover, distance: Distance): Distance {
  return {
    left: distance.left === 0 ? left : Math.round(left + distance.left),
    top: distance.top === 0 ? top : Math.round(top + distance.top),
  };
}

/**
 * The package with the plan's items `distance` from where they started. It does not matter where
 * they are now, so a move of many steps does not add up rounding.
 */
export function moveItems(
  dashboardPackage: DashboardPackage,
  fileName: string,
  screenIndex: number,
  plan: MovePlan,
  distance: Distance,
): DashboardPackage {
  const by = allowed(plan, distance);
  return plan.movers.reduce((current, mover) => {
    const to = movedPosition(mover, by);
    return updateItem(current, fileName, screenIndex, mover.path, (item) =>
      withSetting(withSetting(item, 'Left', to.left), 'Top', to.top),
    );
  }, dashboardPackage);
}

/** Read from the raw JSON too, for an item of an unknown type. */
export function writtenPosition({ props }: Item): { left: number; top: number } | null {
  const left: unknown = Reflect.get(props, 'Left');
  const top: unknown = Reflect.get(props, 'Top');
  return typeof left === 'number' && typeof top === 'number' ? { left, top } : null;
}

/** Whether a formula sets `key` of the item in live mode. */
export function hasFormula(item: Item, key: string): boolean {
  const binding = member(member(item.props, 'Bindings'), key);
  if (binding === undefined) return false;
  // None of an unsupported item's bindings is computed, so any of them may set the value, as one
  // of a mode we do not know may.
  if (item.kind === 'Opaque' || member(binding, 'kind') === 'Opaque') return true;
  const expression = member(member(member(binding, 'props'), 'Formula'), 'Expression');
  return typeof expression === 'string' && expression.trim() !== '';
}

function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}
