import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemLocation } from '../live/item-inspection';
import type { LiveState } from '../live/live-state';
import type { Item } from '../model/dashboard';
import { itemBindings, type ItemBinding } from './item-bindings';
import { inspectItem, sameInspection, type ShownInspection } from './item-inspection';

export interface InspectedItem {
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

/** The item at `path` of the shown screen (null for none), inspected from the live loop's samples. */
export function useItemInspection(
  fileName: string,
  screenIndex: number,
  path: string | null,
  item: Item | undefined,
): ItemInspection {
  const inspected = useMemo(
    () =>
      path === null || item === undefined
        ? null
        : { location: { fileName, screenIndex, path }, item, bindings: itemBindings(item) },
    [fileName, screenIndex, path, item],
  );
  const [shown, setShown] = useState<{
    source: InspectedItem;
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
    const inspection = inspectItem(
      state,
      source.location,
      source.bindings.map((binding) => binding.property),
    );
    setShown((previous) =>
      previous !== null &&
      previous.source === source &&
      sameInspection(previous.inspection, inspection)
        ? previous
        : { source, inspection },
    );
  }, []);
  return {
    inspected,
    shown: shown !== null && shown.source === inspected ? shown.inspection : null,
    sample,
  };
}
