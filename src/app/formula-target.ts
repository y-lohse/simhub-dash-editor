import { literalText } from '../formula/literal-text';
import {
  BORDER_STYLE_TARGETS,
  ITEM_TARGETS,
  MARGIN_STYLE_TARGETS,
  PADDING_STYLE_TARGETS,
  type TargetType,
} from '../live/bindable-properties';
import type { Item } from '../model/dashboard';
import { formulaBinding } from '../model/edit-formula';
import { settingState, type SettingKey } from '../model/item-settings';

const SUB_TARGETS = new Map([
  ['BorderStyle', BORDER_STYLE_TARGETS],
  ['TextPadding', PADDING_STYLE_TARGETS],
  ['GroupPadding', PADDING_STYLE_TARGETS],
  ['ChildsMargin', MARGIN_STYLE_TARGETS],
]);

function targetType(kind: Item['kind'], key: string): TargetType | undefined {
  if (kind === 'Opaque') return undefined;
  const [first = '', second] = key.split('.');
  return second === undefined ? ITEM_TARGETS[kind].get(first) : SUB_TARGETS.get(first)?.get(second);
}

/** Whether SimHub binds the setting on an item of this kind. */
export function isBindable(kind: Item['kind'], key: SettingKey): boolean {
  const type = targetType(kind, key);
  return type !== undefined && type !== 'unbindable';
}

/** Whether a formula of `property` gives a text, the only result SimHub applies a format to. */
export function takesFormat(item: Item, property: string): boolean {
  const binding = formulaBinding(item, property);
  return targetType(item.kind, property) === 'string' && (binding?.kind ?? 'Formula') === 'Formula';
}

export function isColourSetting(kind: Item['kind'], property: string): boolean {
  return targetType(kind, property) === 'Color';
}

/** What a new formula starts with: the written value; empty when the file has none. */
export function startingFormula(item: Item, key: SettingKey): string {
  const setting = settingState(item, key);
  if (setting.state !== 'set') return '';
  const { value } = setting;
  if (value === '') return '';
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? literalText(value)
    : '';
}
