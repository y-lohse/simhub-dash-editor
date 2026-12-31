// Dragging the rows of the item list, with the browser's own drag and drop: it starts after a few
// pixels, leaves clicks alone and is cancelled by Esc.
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { inFileOrder } from '../model/copy-items';
import { childItems, itemAtPath } from '../model/containers';
import type { Item } from '../model/dashboard';
import { isInside } from '../model/edit-structure';
import { dropTarget, type DropTarget } from './drop-target';

/** What marks a drag as one of items. */
export const ITEM_DRAG = 'application/x-simhub-items';

/** How far each level of the list is indented, in pixels. */
export const INDENT = 16;

export const OPEN_AFTER_MS = 600;
const SCROLL_EDGE = 24;
const SCROLL_STEP = 10;

/** The drop line's place in the list, and the row of the container that takes the items. */
export interface DropMark {
  readonly target: DropTarget;
  readonly top: number;
  readonly left: number;
}

interface Options {
  items: readonly Item[];
  selected: readonly string[];
  /** The dragged items' paths, null without a drag. */
  dragged: readonly string[] | null;
  onDrag: (paths: readonly string[] | null) => void;
  onMove: (paths: readonly string[], container: string, index: number) => void;
  onOpen: (path: string) => void;
}

export function useTreeDrag({ items, selected, dragged, onDrag, onMove, onOpen }: Options) {
  const [mark, setMark] = useState<DropMark | null>(null);
  // The closed container under the pointer, which opens if it stays there.
  const opening = useRef<{ path: string; timer: number } | null>(null);
  const wait = useCallback(
    (path: string | null) => {
      if (opening.current?.path === path) return;
      window.clearTimeout(opening.current?.timer);
      opening.current =
        path === null
          ? null
          : {
              path,
              timer: window.setTimeout(() => {
                onOpen(path);
              }, OPEN_AFTER_MS),
            };
    },
    [onOpen],
  );
  useEffect(
    () => () => {
      window.clearTimeout(opening.current?.timer);
    },
    [],
  );

  const clear = () => {
    setMark(null);
    wait(null);
  };
  // A drag ended elsewhere, by Esc or on a screen, leaves no line.
  if (dragged === null && mark !== null) setMark(null);
  useEffect(() => {
    if (dragged === null) wait(null);
  }, [dragged, wait]);

  /** Where the pointer of `event`, over the list `list`, would drop; null where it cannot. */
  const markAt = (list: HTMLElement, event: DragEvent): DropMark | null => {
    if (dragged === null) return null;
    const bounds = list.getBoundingClientRect();
    const rows = [...list.querySelectorAll<HTMLElement>('[data-item-row]')];
    const row = rows.find((each) => event.clientY < each.getBoundingClientRect().bottom);
    const node = row?.closest<HTMLElement>('[role="treeitem"]');
    const path = node?.dataset['value'];
    const rect = row?.getBoundingClientRect();
    const open = node?.getAttribute('aria-expanded') === 'true';
    const over =
      path === undefined || rect === undefined
        ? null
        : { path, open, fraction: (event.clientY - rect.top) / rect.height };
    const target = dropTarget(items, over, Math.floor((event.clientX - bounds.left) / INDENT) + 1);
    if (dragged.some((each) => isInside(target.container, each))) return null;
    const lineRow = rect ?? rows.at(-1)?.getBoundingClientRect();
    if (lineRow === undefined) return null;
    return {
      target,
      top: (target.edge === 'top' ? lineRow.top : lineRow.bottom) - bounds.top,
      left: (target.level - 1) * INDENT,
    };
  };

  return {
    mark: dragged === null ? null : mark,
    row: {
      onDragStart: (path: string, event: DragEvent) => {
        event.dataTransfer.setData(ITEM_DRAG, '');
        event.dataTransfer.effectAllowed = 'move';
        onDrag(selected.includes(path) ? inFileOrder(selected) : [path]);
      },
      onDragEnd: () => {
        clear();
        onDrag(null);
      },
    },
    list: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!event.dataTransfer.types.includes(ITEM_DRAG)) return;
        const list = event.currentTarget;
        const scroller = list.parentElement;
        if (scroller !== null) {
          const { top, bottom } = scroller.getBoundingClientRect();
          if (event.clientY < top + SCROLL_EDGE) scroller.scrollTop -= SCROLL_STEP;
          else if (event.clientY > bottom - SCROLL_EDGE) scroller.scrollTop += SCROLL_STEP;
        }
        const next = markAt(list, event);
        setMark(next);
        const inside = next !== null && next.target.container === next.target.row;
        const holder = inside ? itemAtPath(items, next.target.container) : undefined;
        wait(
          holder !== undefined && childItems(holder).length > 0 ? (next?.target.row ?? null) : null,
        );
        if (next !== null) event.preventDefault();
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        const to = event.relatedTarget;
        if (!(to instanceof Node && event.currentTarget.contains(to))) clear();
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!event.dataTransfer.types.includes(ITEM_DRAG)) return;
        event.preventDefault();
        const at = markAt(event.currentTarget, event);
        clear();
        // The row dragged may be gone after the move, and with it its `dragend`.
        onDrag(null);
        if (at !== null && dragged !== null) {
          onMove(dragged, at.target.container, at.target.index);
        }
      },
    },
  };
}
