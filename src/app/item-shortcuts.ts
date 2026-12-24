// The keys of copying, cutting, pasting, duplicating and deleting items.
import { commandHeld, type Platform } from './use-history-keys';

export type ItemAction = 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete';

const LETTERS: Record<string, ItemAction> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
  d: 'duplicate',
};

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

export function itemShortcut(event: Keys, platform: Platform): ItemAction | null {
  if (event.altKey || event.shiftKey) return null;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    return event.ctrlKey || event.metaKey ? null : 'delete';
  }
  // The letter typed, not the physical key.
  return commandHeld(event, platform) ? (LETTERS[event.key.toLowerCase()] ?? null) : null;
}

export function shortcutLabel(action: ItemAction, platform: Platform): string {
  const mac = platform === 'mac';
  if (action === 'delete') return mac ? '⌫' : 'Del';
  const letter = Object.keys(LETTERS).find((key) => LETTERS[key] === action) ?? '';
  return `${mac ? '⌘' : 'Ctrl+'}${letter.toUpperCase()}`;
}
