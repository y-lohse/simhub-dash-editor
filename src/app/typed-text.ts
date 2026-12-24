import type { Item } from '../model/dashboard';
import { withoutSetting, withSetting } from '../model/item-settings';
import { applyChanges, textareaText } from './line-endings';

/**
 * `item` with its `Text` as a field that was entered on `before` now holds it. What is left as it
 * was keeps its line breaks, and a text taken back leaves the item as it was, a missing `Text`
 * included.
 */
export function withTypedText(item: Item, before: Item, typed: string): Item {
  if (item.kind !== 'TextItem' || before.kind !== 'TextItem') return item;
  const original = before.props.Text;
  const held = textareaText(original ?? '');
  if (typed === held) {
    return original === undefined
      ? withoutSetting(item, 'Text')
      : withSetting(item, 'Text', original);
  }
  let from = 0;
  while (from < held.length && held[from] === typed[from]) from++;
  let same = 0;
  while (
    same < held.length - from &&
    same < typed.length - from &&
    held[held.length - 1 - same] === typed[typed.length - 1 - same]
  ) {
    same++;
  }
  const change = { from, to: held.length - same, insert: typed.slice(from, typed.length - same) };
  return withSetting(item, 'Text', applyChanges(original ?? '', [change]));
}
