import { useEffect } from 'react';
import type { Drawing } from './drawn-items';
import type { ItemResize } from './use-item-resize';
import { arrowsTaken } from './use-move-keys';

/** Cmd/Ctrl + Alt/Option + arrows resize the selected items by 1 px, with Shift by 10. */
export function useResizeKeys(
  resize: ItemResize,
  paths: readonly string[],
  drawing: Drawing,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (paths.length === 0 || event.defaultPrevented) return;
      if (!event.altKey || !(event.ctrlKey || event.metaKey) || arrowsTaken(event.target)) return;
      const length = event.shiftKey ? 10 : 1;
      // Also with nothing to resize: the browser may switch tabs.
      if (resize.nudge(paths, drawing, event.key, length, event.timeStamp)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [resize, paths, drawing]);
}
