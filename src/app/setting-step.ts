// What one undo step of a field writes to its items: docs/decisions/0035-editing-several-items.md.
import type { ItemLocation } from '../live/item-inspection';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type Item, type ItemId } from '../model/dashboard';
import { updateScreen, updateScreenItem } from '../model/edit-dashboard';
import { withImageSize } from '../model/image-size';
import { withoutSetting, withSetting, type SettingValue } from '../model/item-settings';
import { looksSame, ownValue, resetDefault } from './field-value';
import type { Gesture } from './history';
import type { NumberControl, Setting } from './setting-table';

/** An item a field edits, as it was when the field was drawn. */
export interface EditedItem {
  readonly item: Item;
  readonly location: Pick<ItemLocation, 'fileName' | 'screenIndex' | 'path'>;
}

type ItemKey = ItemId | string;

export interface SettingStep {
  readonly gesture: Gesture;
  /** The items as they were before the step's first change; null until there is one. */
  before: ReadonlyMap<ItemKey, Item> | null;
  /** The items as the step wrote them. */
  readonly made: WeakSet<Item>;
}

export function newStep(): SettingStep {
  return { gesture: Symbol(), before: null, made: new WeakSet() };
}

/**
 * What one item gets, from its value now and at the start of the step, null where it has none; null
 * leaves it as it is.
 */
export type NextValue = (
  now: SettingValue | null,
  start: SettingValue | null,
  setting: Setting,
) => SettingValue | null;

/** Each item's own number plus `by`, within the limits; an item without a number gets none. */
export function added(by: number, from: 'now' | 'start'): NextValue {
  return (now, start, setting) => {
    const own = from === 'now' ? now : start;
    if (typeof own !== 'number' || setting.control !== 'number') return null;
    return by === 0 ? own : limited(setting, own + by);
  };
}

export function limited({ min, max, integer }: NumberControl, value: number): number {
  const within = Math.min(max, Math.max(min, value));
  // 15 digits, so that 0.1 + 0.2 is 0.3.
  return integer ? Math.round(within) : Number(within.toPrecision(15));
}

/** An item that shows its next value already stays the same object, without a key it omits. */
export function writeStep(
  step: SettingStep,
  current: DashboardPackage,
  targets: readonly EditedItem[],
  settings: readonly Setting[],
  next: NextValue,
): DashboardPackage {
  return changeStep(step, current, targets, settings, (item, start) => {
    const values = settings.map((setting) => {
      const now = ownValue(item, setting);
      return { setting, now, to: next(now, ownValue(start, setting), setting) ?? now };
    });
    if (values.every(({ setting, now, to }) => looksSame(setting, now, to))) return item;
    // From the start again, so that a value back where it was leaves nothing behind.
    const base = step.made.has(item) ? start : item;
    return values.reduce(
      (edited, { setting, to }) =>
        to === null || looksSame(setting, to, ownValue(edited, setting))
          ? edited
          : withSetting(edited, setting.key, to),
      base,
    );
  });
}

/** The step's change by `update`, which gets each item now and as it was before the step. */
export function changeStep(
  step: SettingStep,
  current: DashboardPackage,
  targets: readonly EditedItem[],
  settings: readonly Setting[],
  update: (item: Item, start: Item) => Item,
): DashboardPackage {
  const starts = new Map(step.before);
  const changed = updateTargets(current, targets, (item, key) => {
    const start = starts.get(key) ?? item;
    starts.set(key, start);
    const updated = update(item, start);
    // Back where it was, it keeps a box that does not fit its image too.
    const next = updated === start ? start : sized(item, updated, settings, current, targets);
    if (next !== item) step.made.add(next);
    return next;
  });
  if (changed !== current) step.before ??= starts;
  return changed;
}

/** Every item as it was before the step. */
export function restoreStep(
  step: SettingStep,
  current: DashboardPackage,
  targets: readonly EditedItem[],
): DashboardPackage {
  return updateTargets(current, targets, (item, key) => step.before?.get(key) ?? item);
}

/** Takes the keys out of the file; those without a known default only with `all`. */
export function removeSettings(
  current: DashboardPackage,
  targets: readonly EditedItem[],
  settings: readonly Setting[],
  all: boolean,
): DashboardPackage {
  return updateTargets(current, targets, (item) => {
    const next = settings
      .filter((setting) => all || resetDefault(item, setting) !== undefined)
      .reduce((edited, { key }) => withoutSetting(edited, key), item);
    return sized(item, next, settings, current, targets);
  });
}

/** A setting that sizes the image also writes the box of an automatically sized one. */
function sized(
  item: Item,
  next: Item,
  settings: readonly Setting[],
  current: DashboardPackage,
  [first]: readonly EditedItem[],
): Item {
  if (next === item || !settings.some(({ sizesImage }) => sizesImage === true)) return next;
  const file = [current.main, ...current.widgets].find(
    ({ fileName }) => fileName === first?.location.fileName,
  );
  return withImageSize(next, file?.dashboard.Images ?? []);
}

/**
 * The package with each item changed by `update`. An item no longer where the field was drawn for it
 * is left out: its place may be another item's by now.
 */
function updateTargets(
  current: DashboardPackage,
  targets: readonly EditedItem[],
  update: (item: Item, key: ItemKey) => Item,
): DashboardPackage {
  const [first] = targets;
  if (first === undefined) return current;
  const { fileName, screenIndex } = first.location;
  // A container before what is in it: putting it back must not undo what is written in it.
  const ordered = [...targets].sort((a, b) => a.location.path.length - b.location.path.length);
  return updateScreen(current, fileName, screenIndex, (screen) =>
    ordered.reduce((edited, { item, location: { path } }) => {
      const now = itemAtPath(edited.Items ?? [], path);
      if (now === undefined || now[ITEM_ID] !== item[ITEM_ID]) return edited;
      return updateScreenItem(edited, path, (found) => update(found, found[ITEM_ID] ?? path));
    }, screen),
  );
}
