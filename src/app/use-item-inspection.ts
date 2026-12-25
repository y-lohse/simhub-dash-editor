import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { itemKey, screenKey, type ItemLocation } from '../live/item-inspection';
import type { LiveState } from '../live/live-state';
import { itemAtPath } from '../model/containers';
import { ITEM_ID, type Item } from '../model/dashboard';
import { countingValues, passedProperty } from '../model/received-values';
import { itemBindings, type ItemBinding } from './item-bindings';
import { inspectItem, sameInspection, type ShownInspection } from './item-inspection';
import { variableMode } from './variable-mode';

export interface InspectedItem {
  /** The item, whatever its place. */
  readonly key: string;
  readonly location: ItemLocation;
  readonly item: Item;
  readonly bindings: readonly ItemBinding[];
}

export interface ItemInspection {
  readonly inspected: InspectedItem | null;
  /** The inspected item's live results; null until the loop's next sample. */
  readonly shown: ShownInspection | null;
  /** Reads the inspected item's results from the live state; re-renders only when they change. */
  readonly sample: (state: LiveState) => void;
}

/**
 * The item at `path` (null for none) of the shown screen, whose items are `items`, inspected from the
 * live loop's samples.
 */
export function useItemInspection(
  fileName: string,
  screenIndex: number,
  screen: string,
  path: string | null,
  items: readonly Item[],
): ItemInspection {
  const inspected = useMemo(
    () => (path === null ? null : inspectedItem(fileName, screenIndex, screen, path, items)),
    [fileName, screenIndex, screen, path, items],
  );
  const [shown, setShown] = useState<{
    key: string;
    inspection: ShownInspection;
  } | null>(null);
  // Read by the live loop's sample, so that another selection doesn't restart the loop.
  const current = useRef(inspected);
  useEffect(() => {
    current.current = inspected;
  }, [inspected]);
  const sample = useCallback((state: LiveState) => {
    const source = current.current;
    if (source === null) return;
    const key = inspectionKey(source);
    const inspection = inspectItem(
      state,
      source.location,
      source.item,
      source.bindings.map((binding) => binding.property),
    );
    setShown((previous) =>
      previous !== null && previous.key === key && sameInspection(previous.inspection, inspection)
        ? previous
        : { key, inspection },
    );
  }, []);
  return {
    inspected,
    shown:
      shown !== null && inspected !== null && shown.key === inspectionKey(inspected)
        ? shown.inspection
        : null,
    sample,
  };
}

/** The item at `path` of the screen whose items are `items`; null when there is none. */
export function inspectedItem(
  fileName: string,
  screenIndex: number,
  screen: string,
  path: string,
  items: readonly Item[],
): InspectedItem | null {
  const item = itemAtPath(items, path);
  if (item === undefined) return null;
  const segments = path.split('.');
  const ids = segments.map(
    (_, i) => itemAtPath(items, segments.slice(0, i + 1).join('.'))?.[ITEM_ID],
  );
  const location = { fileName, screenIndex, screen, path, ids };
  return {
    key: itemKey(item[ITEM_ID], screenKey(fileName, screen), path, ''),
    location,
    item,
    bindings: [...itemBindings(item), ...passedBindings(item)],
  };
}

/** The values a widget item passes, which are formulas of it like those of its settings. */
function passedBindings(item: Item): ItemBinding[] {
  if (item.kind !== 'WidgetItem') return [];
  return countingValues(item).map((variable) => ({
    property: passedProperty(variable.VariableName ?? ''),
    mode: variableMode(variable),
    formula: variable.ValueExpression?.Expression ?? null,
  }));
}

/** The same while an edit leaves what is inspected: the item and its bound properties. */
function inspectionKey({ key, bindings }: InspectedItem): string {
  return JSON.stringify([key, ...bindings.map(({ property }) => property)]);
}
