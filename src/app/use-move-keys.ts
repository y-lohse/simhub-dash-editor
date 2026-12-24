import { useEffect } from 'react';
import type { Item } from '../model/dashboard';
import type { ItemOutline } from '../renderer/item-outlines';
import { containerMatrix } from './move-direction';
import { isTextField } from './text-field';
import type { ItemMove } from './use-item-move';

/** Controls whose arrow keys are their own. */
const ARROW_USERS = ['tree', 'slider', 'separator', 'radiogroup', 'tablist', 'listbox', 'grid']
  .map((role) => `[role="${role}"]`)
  .join(', ');

/** The arrow keys move the selected items by 1 px, with Shift by 10. */
export function useMoveKeys(
  move: ItemMove,
  paths: readonly string[],
  outlines: readonly ItemOutline[],
  items: readonly Item[],
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const [first] = paths;
      if (first === undefined || event.defaultPrevented) return;
      // Alt + arrows are the browser's and, with Cmd/Ctrl, kept for resizing.
      if (event.altKey || event.ctrlKey || event.metaKey || isTextField(event.target)) return;
      if (event.target instanceof Element && event.target.closest(ARROW_USERS) !== null) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      const matrix = containerMatrix(outlines, items, first);
      const length = event.shiftKey ? 10 : 1;
      // When the key was pressed, however long the press before took to show.
      if (move.nudge(paths, matrix, event.key, length, event.timeStamp)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [move, paths, outlines, items]);
}
