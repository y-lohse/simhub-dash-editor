import { useRef } from 'react';
import type { ItemLocation } from '../live/item-inspection';
import type { Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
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
  readonly write: (value: SettingValue) => void;
  /** Puts the item back as it was before the first write since `start`, leaving no step. */
  readonly restore: () => void;
  /** Removes the keys from the file, as a step of its own. */
  readonly reset: () => void;
  /** A change of more than the field's keys, as a step of its own. */
  readonly replace: (update: (item: Item) => Item) => void;
}

export function useSettingEdit(
  { fileName, screenIndex, path }: ItemLocation,
  keys: readonly SettingKey[],
  onEdit: OnEdit,
): SettingEdit {
  const session = useRef<{ gesture: Gesture; before: Item | null }>({
    gesture: Symbol(),
    before: null,
  });
  const change = (update: (item: Item) => Item, gesture?: Gesture) => {
    onEdit((current) => updateItem(current, fileName, screenIndex, path, update), gesture);
  };
  return {
    start: () => {
      session.current = { gesture: Symbol(), before: null };
    },
    write: (value) => {
      const started = session.current;
      change((item) => {
        const next = keys.reduce((edited, key) => withSetting(edited, key, value), item);
        if (next !== item) started.before ??= item;
        return next;
      }, started.gesture);
    },
    restore: () => {
      const started = session.current;
      change((item) => started.before ?? item, started.gesture);
    },
    reset: () => {
      change((item) => keys.reduce(withoutSetting, item));
    },
    replace: (update) => {
      change(update);
    },
  };
}
