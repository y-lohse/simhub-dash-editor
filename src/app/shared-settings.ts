// Which settings several items share: docs/decisions/0035-editing-several-items.md.
import { sameComputed } from '../live/reuse-computed';
import { setActions, type ButtonAction } from '../model/button-item';
import type { Item } from '../model/dashboard';
import { hasFormula } from '../model/move-items';
import { whyNotWritable } from '../model/unsupported-item';
import { ownValue } from './field-value';
import { SETTINGS, type Setting } from './setting-table';
import type { InspectedItem } from './use-item-inspection';

/** `action` is the one chosen for buttons; null when theirs differ. */
export function sharedSettings(
  items: readonly Item[],
  action: ButtonAction | null,
): readonly Setting[] {
  const [first, ...others] = [...new Set(items.map(({ kind }) => kind))];
  if (first === undefined) return [];
  return rowsOf(first).filter(
    (setting) =>
      setting.key !== 'Name' &&
      others.every((kind) => rowsOf(kind).some((row) => sameMeaning(row, setting))) &&
      items.every((item) => offers(item, setting, action)) &&
      // An index names a screen of one widget file.
      (setting.control !== 'screen' || new Set(items.map(widgetFile)).size === 1),
  );
}

/** On how many of the items a formula sets `key`. */
export function countFormulas(items: readonly InspectedItem[], key: string): number {
  return items.filter(({ item, bindings }) =>
    item.kind === 'Opaque'
      ? hasFormula(item, key)
      : bindings.some(({ property }) => property === key),
  ).length;
}

function rowsOf(kind: Item['kind']): readonly Setting[] {
  return SETTINGS.filter((setting) => setting.kinds.includes(kind));
}

/** Two types' settings are one when their rows say the same, key, limits and choices included. */
function sameMeaning(a: Setting, b: Setting): boolean {
  return a === b || sameComputed({ ...a, kinds: null }, { ...b, kinds: null });
}

function offers(item: Item, setting: Setting, action: ButtonAction | null): boolean {
  const { key, shownWith, shownWithAction } = setting;
  if (
    item.kind === 'Opaque' &&
    (key === 'Left' || key === 'Top' || key === 'Width' || key === 'Height')
  ) {
    return whyNotWritable(item, key) === null;
  }
  if (shownWithAction !== undefined) {
    return (
      action === shownWithAction ||
      (item.kind === 'ButtonItem' && setActions(item.props).some((own) => own === shownWithAction))
    );
  }
  if (shownWith === undefined) return true;
  const switched = SETTINGS.find(
    (row) => row.key === shownWith.key && row.kinds.includes(item.kind),
  );
  const value = switched === undefined ? null : ownValue(item, switched);
  return shownWith.values.some((candidate) => candidate === value);
}

function widgetFile(item: Item): string | undefined {
  return item.kind === 'WidgetItem' ? item.props.FileName?.toLowerCase() : undefined;
}
