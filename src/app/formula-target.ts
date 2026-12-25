import { literalText } from '../formula/literal-text';
import {
  BORDER_STYLE_TARGETS,
  ITEM_TARGETS,
  MARGIN_STYLE_TARGETS,
  PADDING_STYLE_TARGETS,
} from '../live/bindable-properties';
import type { Item } from '../model/dashboard';
import { settingState, type SettingKey } from '../model/item-settings';

const SUB_TARGETS = new Map([
  ['BorderStyle', BORDER_STYLE_TARGETS],
  ['TextPadding', PADDING_STYLE_TARGETS],
  ['GroupPadding', PADDING_STYLE_TARGETS],
  ['ChildsMargin', MARGIN_STYLE_TARGETS],
]);

/** What SimHub takes a formula on `property` of an item of this kind to give. */
function targetType(kind: Item['kind'], property: string) {
  if (kind === 'Opaque') return undefined;
  const [first = '', second] = property.split('.');
  return second === undefined ? ITEM_TARGETS[kind].get(first) : SUB_TARGETS.get(first)?.get(second);
}

/** Whether SimHub binds the setting on an item of this kind. */
export function isBindable(kind: Item['kind'], key: SettingKey): boolean {
  const type = targetType(kind, key);
  return type !== undefined && type !== 'unbindable';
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
