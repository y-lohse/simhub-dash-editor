// The keys of copying, cutting, pasting, duplicating, deleting and reordering items.
import type { Order } from '../model/order-items';
import { commandHeld, type Platform } from './use-history-keys';

export type ItemAction = 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete' | Order;

// Figma's: alone to the front or back, with Cmd/Ctrl one step.
const BRACKETS: Record<string, { alone: Order; command: Order }> = {
  ']': { alone: 'front', command: 'forward' },
  '[': { alone: 'back', command: 'backward' },
};

const LETTERS: Record<string, ItemAction> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
  d: 'duplicate',
};

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

export function itemShortcut(event: Keys, platform: Platform): ItemAction | null {
  const bracket = BRACKETS[event.key];
  if (bracket !== undefined) {
    // Some keyboards type brackets with Alt, AltGr or Shift, so those are not rejected. AltGr can
    // arrive as Ctrl + Alt.
    const altGr = platform !== 'mac' && event.ctrlKey && event.altKey;
    if (!altGr && commandHeld(event, platform)) return bracket.command;
    return altGr || !(event.ctrlKey || event.metaKey) ? bracket.alone : null;
  }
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
  for (const [key, { alone, command }] of Object.entries(BRACKETS)) {
    if (action === alone) return key;
    if (action === command) return `${mac ? '⌘' : 'Ctrl+'}${key}`;
  }
  const letter = Object.keys(LETTERS).find((key) => LETTERS[key] === action) ?? '';
  return `${mac ? '⌘' : 'Ctrl+'}${letter.toUpperCase()}`;
}
