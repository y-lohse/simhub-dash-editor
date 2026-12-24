import type { Item } from '../model/dashboard';

export { childItems } from '../model/containers';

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
