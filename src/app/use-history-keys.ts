import { redone, undone, type History } from './history';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';

export type Platform = 'mac' | 'windows' | 'other';

export function platformOf(userAgent: string): Platform {
  // An iPad says "Mac" too, and its keyboard has the same Cmd key.
  if (userAgent.includes('Mac')) return 'mac';
  return userAgent.includes('Windows') ? 'windows' : 'other';
}

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** Cmd on a Mac, Ctrl elsewhere. */
export function commandHeld(
  { ctrlKey, metaKey }: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>,
  platform: Platform,
): boolean {
  return platform === 'mac' ? metaKey && !ctrlKey : ctrlKey && !metaKey;
}

export function historyShortcut(
  { key, ctrlKey, metaKey, shiftKey, altKey }: Keys,
  platform: Platform,
): 'undo' | 'redo' | null {
  // AltGr arrives as Ctrl+Alt on Windows, and types characters.
  if (!commandHeld({ ctrlKey, metaKey }, platform) || altKey) return null;
  // The letter typed, not the physical key: Z is elsewhere on an AZERTY keyboard.
  const letter = key.toLowerCase();
  if (letter === 'z') return shiftKey ? 'redo' : 'undo';
  return letter === 'y' && platform === 'windows' && !shiftKey ? 'redo' : null;
}

/**
 * Undo and redo from the keyboard, everywhere but in a text field, in a dialog and while `suspended`.
 */
export function useHistoryKeys(
  suspended: boolean,
  onHistory: (change: (history: History) => History) => void,
): void {
  useKeyDown(
    (event) => {
      const platform = platformOf(navigator.userAgent);
      const action = historyShortcut(event, platform);
      if (action === null || isTextField(event.target)) return;
      // Also with nothing to do: the browser would undo what was typed in a field left earlier.
      event.preventDefault();
      // Not `modalOpen`: a dialog is on the page while it fades out, and what it did can be undone.
      const inDialog =
        event.target instanceof Element && event.target.closest('[aria-modal="true"]') !== null;
      if (!suspended && !inDialog) onHistory(action === 'undo' ? undone : redone);
    },
    { capture: true },
  );
}
