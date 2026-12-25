// The keys of copying, cutting, pasting, duplicating, deleting, reordering and grouping items.
import type { Order } from '../model/order-items';
import { commandHeld, type Platform } from './use-history-keys';

export type Grouping = 'group' | 'layer' | 'ungroup';

export type ItemAction = 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete' | Order | Grouping;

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

type Keys = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

export function itemShortcut(event: Keys, platform: Platform): ItemAction | null {
  const bracket = BRACKETS[event.key];
  if (bracket !== undefined) {
    // Some keyboards type brackets with Alt, AltGr or Shift, so those are not rejected. AltGr can
    // arrive as Ctrl + Alt.
    const altGr = platform !== 'mac' && event.ctrlKey && event.altKey;
    if (!altGr && commandHeld(event, platform)) return bracket.command;
    return altGr || !(event.ctrlKey || event.metaKey) ? bracket.alone : null;
  }
  if (isG(event) && commandHeld(event, platform)) {
    if (event.altKey) return event.shiftKey ? null : 'layer';
    return event.shiftKey ? 'ungroup' : 'group';
  }
  if (event.altKey || event.shiftKey) return null;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    return event.ctrlKey || event.metaKey ? null : 'delete';
  }
  // The letter typed, not the physical key.
  return commandHeld(event, platform) ? (LETTERS[event.key.toLowerCase()] ?? null) : null;
}

/**
 * The letter typed, as for the others. With Option or AltGr another character is typed (© on a US
 * Mac), so then the key itself counts, unless it types another letter.
 */
function isG({ key, code, altKey }: Keys): boolean {
  if (key.toLowerCase() === 'g') return true;
  return altKey && code === 'KeyG' && !/^[a-z]$/i.test(key);
}

export function shortcutLabel(action: ItemAction, platform: Platform): string {
  const mac = platform === 'mac';
  if (action === 'group') return mac ? '⌘G' : 'Ctrl+G';
  if (action === 'layer') return mac ? '⌥⌘G' : 'Ctrl+Alt+G';
  if (action === 'ungroup') return mac ? '⇧⌘G' : 'Ctrl+Shift+G';
  if (action === 'delete') return mac ? '⌫' : 'Del';
  for (const [key, { alone, command }] of Object.entries(BRACKETS)) {
    if (action === alone) return key;
    if (action === command) return `${mac ? '⌘' : 'Ctrl+'}${key}`;
  }
  const letter = Object.keys(LETTERS).find((key) => LETTERS[key] === action) ?? '';
  return `${mac ? '⌘' : 'Ctrl+'}${letter.toUpperCase()}`;
}
