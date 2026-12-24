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

/** Whether SimHub binds the setting on an item of this kind. */
export function isBindable(kind: Item['kind'], key: SettingKey): boolean {
  if (kind === 'Opaque') return false;
  const [first = '', second] = key.split('.');
  const type =
    second === undefined ? ITEM_TARGETS[kind].get(first) : SUB_TARGETS.get(first)?.get(second);
  return type !== undefined && type !== 'unbindable';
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
