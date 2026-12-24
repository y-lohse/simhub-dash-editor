// Which item is which through every edit: docs/decisions/0007-editing-the-open-dashboard.md.
import { childItems, isContainer, withChildItems } from './containers';
import { ITEM_ID, type Item, type ItemId } from './dashboard';

let lastId: ItemId = 0;

export function withNewId(item: Item): Item {
  return { ...item, [ITEM_ID]: ++lastId };
}

/** A copy of the item that is another item, and so is everything in it. */
export function asNewItem(item: Item): Item {
  const renewed = withNewId(item);
  if (!isContainer(renewed) || renewed.props.Childrens === undefined) return renewed;
  return withChildItems(renewed, childItems(renewed).map(asNewItem));
}
