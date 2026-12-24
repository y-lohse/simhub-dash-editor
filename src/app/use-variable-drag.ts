// Reordering a file's variables by dragging their rows, with the browser's own drag and drop, as in
// the item list: Esc cancels it.
import { useState, type DragEvent } from 'react';

const VARIABLE_DRAG = 'application/x-simhub-variable';

const SCROLL_EDGE = 24;
const SCROLL_STEP = 10;

/** The drop line of the row at `index`: at the gap above it, or below the last one. */
export type DropLine = 'top' | 'bottom' | null;

export function useVariableDrag(
  identities: readonly string[],
  onMove: (identity: string, to: number) => void,
) {
  const [dragged, setDragged] = useState<string | null>(null);
  // The gap the variable would go to: 0 above the first, the count below the last.
  const [gap, setGap] = useState<number | null>(null);
  const end = () => {
    setDragged(null);
    setGap(null);
  };
  const gapAt = (index: number, event: DragEvent) => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    return event.clientY < top + height / 2 ? index : index + 1;
  };
  const taken = (event: DragEvent) =>
    dragged !== null && event.dataTransfer.types.includes(VARIABLE_DRAG);

  return {
    lineOf: (index: number): DropLine => {
      if (gap === index) return 'top';
      return gap === identities.length && index === identities.length - 1 ? 'bottom' : null;
    },
    row: (identity: string, index: number) => ({
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.setData(VARIABLE_DRAG, '');
        event.dataTransfer.effectAllowed = 'move';
        setDragged(identity);
      },
      onDragEnd: end,
      onDragOver: (event: DragEvent) => {
        if (!taken(event)) return;
        event.preventDefault();
        const scroller = event.currentTarget.closest('[role="tabpanel"]');
        if (scroller !== null) {
          const { top, bottom } = scroller.getBoundingClientRect();
          if (event.clientY < top + SCROLL_EDGE) scroller.scrollTop -= SCROLL_STEP;
          else if (event.clientY > bottom - SCROLL_EDGE) scroller.scrollTop += SCROLL_STEP;
        }
        setGap(gapAt(index, event));
      },
      onDrop: (event: DragEvent) => {
        if (!taken(event) || dragged === null) return;
        event.preventDefault();
        const at = gapAt(index, event);
        const from = identities.indexOf(dragged);
        end();
        onMove(dragged, at > from ? at - 1 : at);
      },
    }),
    list: {
      onDragLeave: (event: DragEvent) => {
        const to = event.relatedTarget;
        if (!(to instanceof Node && event.currentTarget.contains(to))) setGap(null);
      },
    },
  };
}
