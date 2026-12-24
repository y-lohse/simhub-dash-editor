import { useEffect } from 'react';
import type { Item } from '../model/dashboard';
import { hasOwnLock } from '../model/item-lock';
import { itemAtPath } from './problem-item';
import { isTextField } from './text-field';

/**
 * Shift + Cmd/Ctrl + L locks all the selected items if any is unlocked, else unlocks them all.
 * In Preview, a text field, or with an open menu or dialog it does nothing.
 */
export function useLockKeys(
  preview: boolean,
  items: readonly Item[],
  selected: readonly string[],
  onLock: (paths: readonly string[], locked: boolean) => void,
): void {
  useEffect(() => {
    if (preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // With Shift the key arrives as "L".
      if (event.key.toLowerCase() !== 'l' || !event.shiftKey || event.altKey) return;
      if (!(event.ctrlKey || event.metaKey) || event.repeat || isTextField(event.target)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      if (selected.length === 0) return;
      event.preventDefault();
      const unlocked = selected.some((path) => {
        const item = itemAtPath(items, path);
        return item !== undefined && !hasOwnLock(item);
      });
      onLock(selected, unlocked);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [preview, items, selected, onLock]);
}
