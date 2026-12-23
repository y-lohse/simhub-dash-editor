import type { Item } from '../model/dashboard';

/** The item's kind, or the raw `$type` of an item the model does not understand. */
export function itemType(item: Item): string {
  if (item.kind !== 'Opaque') return item.kind;
  const type = item.props['$type'];
  return typeof type === 'string' ? `unsupported: ${type}` : 'unsupported: no $type';
}

export function itemName(item: Item): string | undefined {
  const name = item.props['Name'];
  return typeof name === 'string' ? name : undefined;
}

/** Children of a `Layer` or `GroupItem`; an unsupported item's children stay raw JSON. */
export function childItems(item: Item): Item[] {
  return item.kind === 'Layer' || item.kind === 'GroupItem' ? (item.props.Childrens ?? []) : [];
}
