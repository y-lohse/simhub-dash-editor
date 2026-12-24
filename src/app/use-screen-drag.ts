// Reordering a file's screens by dragging their rows, with the browser's own drag and drop, as in
// the item list: Esc cancels it.
import { useState, type DragEvent } from 'react';

/** What marks a drag as one of a screen, which the item list and the screens do not take for items. */
const SCREEN_DRAG = 'application/x-simhub-screen';

const SCROLL_EDGE = 24;
const SCROLL_STEP = 10;

/** The drop line of the screen at `index`: at the gap above it, or below the last one. */
export type DropLine = 'top' | 'bottom' | null;

/** For the screens of one file: a drag of another file's screen is not taken. */
export function useScreenDrag(count: number, onMove: (from: number, to: number) => void) {
  const [dragged, setDragged] = useState<number | null>(null);
  // The gap the screen would go to: 0 above the first, `count` below the last.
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
    dragged !== null && event.dataTransfer.types.includes(SCREEN_DRAG);

  return {
    lineOf: (index: number): DropLine => {
      if (gap === index) return 'top';
      return gap === count && index === count - 1 ? 'bottom' : null;
    },
    row: (index: number) => ({
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.setData(SCREEN_DRAG, '');
        event.dataTransfer.effectAllowed = 'move';
        setDragged(index);
      },
      onDragEnd: end,
      onDragOver: (event: DragEvent) => {
        if (!taken(event)) return;
        event.preventDefault();
        const scroller = event.currentTarget.closest('nav');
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
        end();
        onMove(dragged, at > dragged ? at - 1 : at);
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
