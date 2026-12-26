import { useRef } from 'react';
import type { Item } from '../model/dashboard';
import type { SettingValue } from '../model/item-settings';
import type { Gesture } from './history';
import type { Edit } from './open-document';
import {
  added,
  changeStep,
  newStep,
  removeSettings,
  restoreStep,
  writeStep,
  type EditedItem,
  type NextValue,
} from './setting-step';
import type { Setting } from './setting-table';

export type OnEdit = (edit: Edit, gesture?: Gesture) => void;

/** The edits one field makes to its items; a field of a set has several settings. */
export interface SettingEdit {
  /** Starts a new undo step: everything written until the next start belongs to it. */
  readonly start: () => void;
  /** `prepare` changes the package first, as part of the same step. */
  readonly write: (value: SettingValue, prepare?: Edit) => void;
  /** Writes what `next` makes of each item's own value. */
  readonly writeEach: (next: (own: SettingValue | null) => SettingValue) => void;
  /** Adds to each item's own number: the one it has now, or the one it had at the start. */
  readonly add: (by: number, from: 'now' | 'start') => void;
  /** Writes into the step a change that is not one value under the keys. */
  readonly change: (update: (item: Item) => Item) => void;
  /** Puts the items back as they were before the first write since `start`, leaving no step. */
  readonly restore: () => void;
  /** Removes the keys whose default is known from the file, as a step of its own. */
  readonly reset: () => void;
  /** As `reset`, whatever the default. */
  readonly clear: () => void;
}

export function useSettingEdit(
  targets: readonly EditedItem[],
  settings: readonly Setting[],
  onEdit: OnEdit,
): SettingEdit {
  const step = useRef(newStep());
  const write = (next: NextValue, prepare?: Edit) => {
    const started = step.current;
    onEdit(
      (current) => writeStep(started, prepare?.(current) ?? current, targets, settings, next),
      started.gesture,
    );
  };
  return {
    start: () => {
      step.current = newStep();
    },
    write: (value, prepare) => {
      write(() => value, prepare);
    },
    writeEach: (next) => {
      write(next);
    },
    add: (by, from) => {
      write(added(by, from));
    },
    change: (update) => {
      const started = step.current;
      onEdit((current) => changeStep(started, current, targets, settings, update), started.gesture);
    },
    restore: () => {
      const started = step.current;
      onEdit((current) => restoreStep(started, current, targets), started.gesture);
    },
    reset: () => {
      onEdit((current) => removeSettings(current, targets, settings, false));
    },
    clear: () => {
      onEdit((current) => removeSettings(current, targets, settings, true));
    },
  };
}
