// What a field of the property panel shows for one item or for several: docs/decisions/0035.
import { namedImage } from '../model/button-item';
import { formatColor, parseColor } from '../model/color';
import type { Item } from '../model/dashboard';
import { settingDefault, settingState, type SettingValue } from '../model/item-settings';
import { textareaText } from './line-endings';
import type { Control, Setting } from './setting-table';

/** What a field shows: one setting or those of a set together, of one item or of several. */
export interface FieldValue {
  /** The value in the file, else SimHub's default; null when neither, or when they differ. */
  readonly value: SettingValue | null;
  readonly mixed: boolean;
  /** The first value, also when they differ. */
  readonly first: SettingValue | null;
  /** No key is in the file. */
  readonly untouched: boolean;
  /** The file's wrongly typed value, the first one, as text; null without one. */
  readonly unreadable: string | null;
  /** How many items have such a value. */
  readonly unreadableItems: number;
  readonly resettable: boolean;
  /** Whether there is a number, on any of the items. */
  readonly hasNumber: boolean;
}

/** The item's own value as its field shows it; null for none, and for one of the wrong type. */
export function ownValue(item: Item, setting: Setting): SettingValue | null {
  const state = settingState(item, setting.key);
  if (state.state === 'absent') return settingDefault(item.kind, setting.key) ?? null;
  return state.state === 'set' && isValueOf(setting, state.value) ? state.value : null;
}

export function resetDefault(item: Item, setting: Setting): SettingValue | undefined {
  return setting.section === 'refresh' ? 0 : settingDefault(item.kind, setting.key);
}

export function settingChange(item: Item, setting: Setting, hasFormula = false) {
  const state = settingState(item, setting.key);
  const fallback = resetDefault(item, setting);
  const changed =
    state.state !== 'absent' &&
    (fallback === undefined || !looksSame(setting, ownValue(item, setting), fallback));
  return {
    marked: hasFormula || changed,
    resettable: changed && fallback !== undefined,
  };
}

export function fieldValue(items: readonly Item[], settings: readonly Setting[]): FieldValue {
  const parts = items.flatMap((item) =>
    settings.map((setting) => {
      const state = settingState(item, setting.key);
      const value = ownValue(item, setting);
      return {
        item,
        value,
        look: look(setting, value),
        untouched: state.state === 'absent',
        unreadable: state.state !== 'absent' && value === null ? JSON.stringify(state.value) : null,
        resettable: settingChange(item, setting).resettable,
      };
    }),
  );
  const [first] = parts;
  const mixed = parts.some((part) => part.look !== first?.look);
  const unreadable = parts.filter((part) => part.unreadable !== null);
  return {
    value: mixed ? null : (first?.value ?? null),
    mixed,
    first: first?.value ?? null,
    untouched: parts.every((part) => part.untouched),
    unreadable: unreadable[0]?.unreadable ?? null,
    unreadableItems: new Set(unreadable.map((part) => part.item)).size,
    resettable: parts.some((part) => part.resettable),
    hasNumber: parts.some((part) => typeof part.value === 'number'),
  };
}

export function looksSame(
  setting: Setting,
  a: SettingValue | null,
  b: SettingValue | null,
): boolean {
  return look(setting, a) === look(setting, b);
}

/** Values with the same look read the same in the field, however the file writes them. */
function look(setting: Setting, value: SettingValue | null): SettingValue | null {
  if (typeof value !== 'string') return value;
  switch (setting.control) {
    case 'colour': {
      const color = parseColor(value);
      return color === null ? value : formatColor(color);
    }
    case 'lines':
      return textareaText(value);
    case 'text':
      return value === setting.blank ? null : value;
    case 'widgetFile':
      return value.toLowerCase();
    case 'image':
      return namedImage(value) ?? null;
    default:
      return value;
  }
}

export function isValueOf(setting: Control, value: unknown): value is SettingValue {
  switch (setting.control) {
    case 'number':
    case 'screen':
      return typeof value === 'number';
    case 'switch':
      return typeof value === 'boolean';
    case 'choice':
    case 'weight':
      // A value the list does not know is still shown.
      return typeof value === typeof setting.options[0]?.value;
    case 'text':
    case 'lines':
    case 'font':
    case 'widgetFile':
    case 'colour':
    case 'image':
      return typeof value === 'string';
    // Its value is an object, which its own field reads.
    case 'action':
    case 'gradient':
      return false;
  }
}
