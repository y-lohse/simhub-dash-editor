import { useRef } from 'react';
import type { ItemLocation } from '../live/item-inspection';
import type { DashboardPackage, Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { withImageSize } from '../model/image-size';
import {
  withoutSetting,
  withSetting,
  type SettingKey,
  type SettingValue,
} from '../model/item-settings';
import type { Gesture } from './history';
import type { Edit } from './open-document';

export type OnEdit = (edit: Edit, gesture?: Gesture) => void;

/** The edits one field makes to its item; a field of a set has several keys. */
export interface SettingEdit {
  /** Starts a new undo step: everything written until the next start belongs to it. */
  readonly start: () => void;
  /** `prepare` changes the package first, as part of the same step. */
  readonly write: (value: SettingValue, prepare?: Edit) => void;
  /** Writes into the step a change that is not one value under the keys. */
  readonly change: (update: (item: Item) => Item) => void;
  /** Puts the item back as it was before the first write since `start`, leaving no step. */
  readonly restore: () => void;
  /** Removes the keys from the file, as a step of its own. */
  readonly reset: () => void;
}

/** With `sizesImage`, a change also writes the box of an automatically sized image. */
export function useSettingEdit(
  { fileName, screenIndex, path }: ItemLocation,
  keys: readonly SettingKey[],
  sizesImage: boolean,
  onEdit: OnEdit,
): SettingEdit {
  const session = useRef<{ gesture: Gesture; before: Item | null }>({
    gesture: Symbol(),
    before: null,
  });
  const apply = (
    update: (item: Item, current: DashboardPackage) => Item,
    gesture?: Gesture,
    prepare?: Edit,
  ) => {
    onEdit((current) => {
      const ready = prepare?.(current) ?? current;
      return updateItem(ready, fileName, screenIndex, path, (item) => update(item, ready));
    }, gesture);
  };
  const sized = (item: Item, next: Item, current: DashboardPackage) => {
    if (!sizesImage || next === item) return next;
    const file = [current.main, ...current.widgets].find((file) => file.fileName === fileName);
    return withImageSize(next, file?.dashboard.Images ?? []);
  };
  const change = (update: (item: Item) => Item, prepare?: Edit) => {
    const started = session.current;
    apply(
      (item, current) => {
        const next = sized(item, update(item), current);
        if (next !== item) started.before ??= item;
        return next;
      },
      started.gesture,
      prepare,
    );
  };
  return {
    start: () => {
      session.current = { gesture: Symbol(), before: null };
    },
    write: (value, prepare) => {
      change(
        (item) => keys.reduce((edited, key) => withSetting(edited, key, value), item),
        prepare,
      );
    },
    change,
    restore: () => {
      const started = session.current;
      apply((item) => started.before ?? item, started.gesture);
    },
    reset: () => {
      apply((item, current) => sized(item, keys.reduce(withoutSetting, item), current));
    },
  };
}
