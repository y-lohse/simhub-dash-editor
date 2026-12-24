import type { Drawing } from './drawn-items';
import type { ItemResize } from './use-item-resize';
import { useKeyDown } from './use-key-down';
import { arrowsTaken } from './use-move-keys';

/**
 * Ctrl + Alt/Option + arrows resize the selected items by 1 px, with Shift by 10. Cmd does too, but
 * Chrome on a Mac keeps Cmd + Option + Left and Right for changing tabs.
 */
export function useResizeKeys(
  resize: ItemResize,
  paths: readonly string[],
  drawing: Drawing,
): void {
  useKeyDown((event) => {
    if (paths.length === 0 || event.defaultPrevented) return;
    if (!event.altKey || !(event.ctrlKey || event.metaKey) || arrowsTaken(event.target)) return;
    const length = event.shiftKey ? 10 : 1;
    // Also with nothing to resize: the browser may switch tabs.
    if (resize.nudge(paths, drawing, event.key, length, event.timeStamp)) event.preventDefault();
  });
}
