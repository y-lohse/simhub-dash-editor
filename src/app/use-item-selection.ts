import { useCallback, useMemo, useState } from 'react';
import type { DashboardPackage, Item } from '../model/dashboard';
import { isLocked } from '../model/item-lock';
import { currentContainer, itemsIn, SCREEN, type ItemSelection } from './item-selection';
import { keptSelection, type ScreenSelection } from './kept-selection';
import { sameScreen, type ScreenRef } from './shown-screen';
import { hasOwnEsc, isTextField } from './text-field';
import { useKeyDown } from './use-key-down';

export interface SelectionControl {
  /** The shown screen, as text. */
  readonly screenKey: string;
  /** What is selected on the shown screen, null for nothing. */
  readonly selection: ItemSelection | null;
  /**
   * Selects the items at `paths`, all in the same container; none clears the selection. Called with
   * an edit, the paths are those after it. `screen` is the shown one unless given.
   */
  readonly select: (paths: readonly string[], screen?: ScreenRef) => void;
  /** Counts the calls that selected something, also what was selected already. */
  readonly picks: number;
}

/**
 * The selected items of the shown screen, whose items are `items`, and the selection's keyboard
 * shortcuts: Cmd/Ctrl + A selects everything unlocked in the current container, Esc goes up to the container,
 * then clears. In Preview they do nothing. The selection of a screen comes back when it is shown
 * again before another one was made. It follows its items through every edit, undo and redo; those
 * that were removed are dropped from it.
 */
export function useItemSelection(
  dashboardPackage: DashboardPackage,
  { fileName, screenIndex }: ScreenRef,
  items: readonly Item[],
  preview: boolean,
): SelectionControl {
  const [stored, setStored] = useState<ScreenSelection | null>(null);
  // Cleared rather than hidden: a redo must not bring back the selection of an undone item.
  const kept = keptSelection(dashboardPackage, stored);
  if (kept !== stored) setStored(kept);
  const selection =
    kept !== null && sameScreen(kept.screen, { fileName, screenIndex }) ? kept.selection : null;
  const [picks, setPicks] = useState(0);
  const select = useCallback(
    (paths: readonly string[], screen: ScreenRef = { fileName, screenIndex }) => {
      if (paths.length > 0) setPicks((count) => count + 1);
      setStored(paths.length === 0 ? null : { screen, selection: { paths }, ids: null });
    },
    [fileName, screenIndex],
  );

  // Capture: before the key closes an open menu.
  useKeyDown(
    (event) => {
      if (preview) return;
      if (event.defaultPrevented || event.altKey || event.shiftKey || isTextField(event.target)) {
        return;
      }
      if (event.key === 'Escape' && hasOwnEsc(event.target)) return;
      // Its own Esc closes it.
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      const command = event.ctrlKey || event.metaKey;
      const container = currentContainer(selection?.paths ?? []);
      if (command && event.key.toLowerCase() === 'a') {
        // The browser would select the page's text.
        event.preventDefault();
        select(itemsIn(items, container).filter((path) => !isLocked(items, path)));
      } else if (!command && event.key === 'Escape' && selection !== null) {
        // The selection may be gone before the key has passed: it must not close the widget too.
        event.preventDefault();
        select(container === SCREEN ? [] : [container]);
      }
    },
    { capture: true },
  );

  const screenKey = `${fileName}/${String(screenIndex)}`;
  return useMemo(
    () => ({ screenKey, selection, select, picks }),
    [screenKey, selection, select, picks],
  );
}
