import { useEffect } from 'react';
import { redone, undone, type History } from './history';
import { isTextField } from './text-field';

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

/** Undo and redo from the keyboard, everywhere but in a text field and in Preview. */
export function useHistoryKeys(
  preview: boolean,
  onHistory: (change: (history: History) => History) => void,
): void {
  useEffect(() => {
    const platform = platformOf(navigator.userAgent);
    const onKeyDown = (event: KeyboardEvent) => {
      const action = historyShortcut(event, platform);
      if (action === null || isTextField(event.target)) return;
      // Also with nothing to do: the browser would undo what was typed in a field left earlier.
      event.preventDefault();
      if (!preview) onHistory(action === 'undo' ? undone : redone);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [preview, onHistory]);
}
