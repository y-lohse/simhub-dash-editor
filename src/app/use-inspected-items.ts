import { useMemo } from 'react';
import type { Item } from '../model/dashboard';
import type { ItemSelection } from './item-selection';
import { inspectedItem, type InspectedItem } from './use-item-inspection';

export type SeveralItems = readonly [InspectedItem, ...InspectedItem[]];

/** The selected items of the shown screen, whose items are `items`; null unless there are several. */
export function useInspectedItems(
  fileName: string,
  screenIndex: number,
  screen: string,
  selection: ItemSelection | null,
  items: readonly Item[],
): SeveralItems | null {
  return useMemo(() => {
    const [first, ...others] = (selection?.paths ?? []).flatMap(
      (path) => inspectedItem(fileName, screenIndex, screen, path, items) ?? [],
    );
    return first === undefined || others.length === 0 ? null : [first, ...others];
  }, [fileName, screenIndex, screen, selection, items]);
}
