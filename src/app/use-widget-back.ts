import type { Followed } from './opened-widgets';
import { useKeyDown } from './use-key-down';
import { usePointerHeld } from './use-pointer-held';
import type { SelectionControl } from './use-item-selection';
import type { useScreenPick } from './use-screen-pick';
import { hasOwnEsc, isTextField } from './text-field';

interface Options {
  screenPick: ReturnType<typeof useScreenPick>;
  shows: Followed;
  select: SelectionControl['select'];
  /** Whether Esc has nothing else to do: no selection, no Preview, and the canvas shows the pick. */
  escGoesBack: boolean;
}

/**
 * Goes back to a canvas above the shown one, selecting the widget item that was opened on it; Esc
 * goes back by one.
 */
export function useWidgetBack({
  screenPick,
  shows,
  select,
  escGoesBack,
}: Options): (level: number) => void {
  const { above } = screenPick.pick;
  const back = (level: number) => {
    const canvas = above[level];
    if (canvas === undefined) return;
    screenPick.back(level, shows);
    if (canvas.opened !== null) select([canvas.opened.path], canvas.held);
  };

  const pressed = usePointerHeld();
  // Capture: before the key closes an open menu.
  useKeyDown(
    (event) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (above.length === 0 || !escGoesBack || pressed.current) return;
      if (isTextField(event.target) || hasOwnEsc(event.target)) return;
      // Its own Esc closes it.
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      event.preventDefault();
      back(above.length - 1);
    },
    { capture: true },
  );
  return back;
}
