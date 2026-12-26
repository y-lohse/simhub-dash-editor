// What the rows of the item list show of the items. An edit of anything else gives equal rows, which
// lets the list stay as it is.
import { childItems } from '../model/containers';
import { ITEM_ID, type Item, type ItemId } from '../model/dashboard';
import { hasOwnLock } from '../model/item-lock';
import { itemBindings } from './item-bindings';
import { itemName, itemType } from './item-summary';

export interface ItemRowData {
  readonly path: string;
  /** What stays with the item when it changes place: its id, or its path without one. */
  readonly key: ItemId | string;
  readonly kind: Item['kind'];
  readonly type: string;
  readonly name: string | undefined;
  readonly formulas: boolean;
  readonly locked: boolean;
  /** The name or type of the outermost locked container, null when there is none. */
  readonly lockedBy: string | null;
  /** In file order. */
  readonly children: readonly ItemRowData[];
}

export function itemRows(items: readonly Item[]): ItemRowData[] {
  return rowsIn(items, '', null);
}

export function sameRows(one: readonly ItemRowData[], other: readonly ItemRowData[]): boolean {
  return (
    one.length === other.length &&
    one.every((row, index) => {
      const next = other[index];
      return (
        next !== undefined &&
        row.path === next.path &&
        row.key === next.key &&
        row.kind === next.kind &&
        row.type === next.type &&
        row.name === next.name &&
        row.formulas === next.formulas &&
        row.locked === next.locked &&
        row.lockedBy === next.lockedBy &&
        sameRows(row.children, next.children)
      );
    })
  );
}

function rowsIn(items: readonly Item[], prefix: string, lockedBy: string | null): ItemRowData[] {
  return items.map((item, index) => {
    const path = `${prefix}${String(index)}`;
    const type = itemType(item);
    const name = itemName(item);
    const locked = hasOwnLock(item);
    return {
      path,
      key: item[ITEM_ID] ?? path,
      kind: item.kind,
      type,
      name,
      formulas: itemBindings(item).length > 0,
      locked,
      lockedBy,
      children: rowsIn(childItems(item), `${path}.`, lockedBy ?? (locked ? name || type : null)),
    };
  });
}
