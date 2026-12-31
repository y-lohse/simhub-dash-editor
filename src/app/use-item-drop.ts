import { useState, type DragEvent } from 'react';
import { ITEM_DRAG } from './use-tree-drag';

/** A row that takes the items dragged in the list; `onItemDrop` is null when it takes none. */
export function useItemDrop(onItemDrop: (() => void) | null) {
  const [over, setOver] = useState(false);
  const taken = (event: DragEvent) =>
    onItemDrop !== null && event.dataTransfer.types.includes(ITEM_DRAG);
  return {
    /** Whether items are held over the row. */
    over,
    dropping: over && onItemDrop !== null,
    onDragEnter: (event: DragEvent) => {
      if (event.dataTransfer.types.includes(ITEM_DRAG)) setOver(true);
    },
    onDragOver: (event: DragEvent) => {
      if (taken(event)) event.preventDefault();
    },
    onDragLeave: (event: DragEvent) => {
      const to = event.relatedTarget;
      if (!(to instanceof Node && event.currentTarget.contains(to))) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!taken(event)) return;
      event.preventDefault();
      onItemDrop?.();
    },
  };
}
