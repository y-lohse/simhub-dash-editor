import { flushSync } from 'react-dom';
import { arrangeShortcut } from './arrange-shortcuts';
import { itemShortcut } from './item-shortcuts';
import { isTextField } from './text-field';
import { platformOf } from './use-history-keys';
import { useKeyDown } from './use-key-down';

/**
 * Arranging and grouping go by what is drawn, and do nothing while that is an earlier version than
 * the dashboard. So a `stale` drawing is redrawn before their keys are handled, not a frame later.
 * Call before the hooks that handle them, which listen in the order they are called in.
 */
export function useRedrawFirst(stale: boolean, redraw: () => void): void {
  useKeyDown(
    (event) => {
      if (!stale || event.repeat || isTextField(event.target)) return;
      const platform = platformOf(navigator.userAgent);
      if (arrangeShortcut(event) === null && itemShortcut(event, platform) === null) return;
      // Rendered at once, so that the listeners after this one see the new drawing.
      flushSync(redraw);
    },
    { capture: true },
  );
}
