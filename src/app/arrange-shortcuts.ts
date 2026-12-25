// Figma's keys for aligning: docs/decisions/0021-aligning-items.md.
import type { Arrangement } from './align-items';
import type { Platform } from './use-history-keys';

export const ARRANGE_LETTERS: Partial<Record<Arrangement, string>> = {
  left: 'A',
  centre: 'H',
  right: 'D',
  top: 'W',
  middle: 'V',
  bottom: 'S',
};

type Keys = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

export function arrangeShortcut(event: Keys): Arrangement | null {
  // AltGr arrives as Ctrl+Alt on Windows, and types characters.
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  // The letter typed; where Option types another character, the key itself, as for Option + G.
  const letter = /^[a-z]$/i.test(event.key)
    ? event.key.toUpperCase()
    : (/^Key([A-Z])$/.exec(event.code)?.[1] ?? null);
  const found = (
    ['left', 'centre', 'right', 'top', 'middle', 'bottom'] satisfies Arrangement[]
  ).find((arrangement) => ARRANGE_LETTERS[arrangement] === letter);
  return found ?? null;
}

export function arrangeShortcutLabel(letter: string, platform: Platform): string {
  return platform === 'mac' ? `⌥${letter}` : `Alt+${letter}`;
}
