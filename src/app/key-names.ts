// Names of Windows virtual-key codes, which SimHub stores for a simulated key.
import type { RecordedKey } from '../model/button-item';
import type { SimulatedKey } from '../model/dashboard';

const NAMES = new Map<number, string>([
  [8, 'Backspace'],
  [9, 'Tab'],
  [13, 'Enter'],
  [19, 'Pause'],
  [20, 'Caps Lock'],
  [27, 'Esc'],
  [32, 'Space'],
  [33, 'Page Up'],
  [34, 'Page Down'],
  [35, 'End'],
  [36, 'Home'],
  [37, 'Left'],
  [38, 'Up'],
  [39, 'Right'],
  [40, 'Down'],
  [44, 'Print Screen'],
  [45, 'Insert'],
  [46, 'Delete'],
  [93, 'Menu'],
  [106, 'Num *'],
  [107, 'Num +'],
  [109, 'Num -'],
  [110, 'Num .'],
  [111, 'Num /'],
  [144, 'Num Lock'],
  [145, 'Scroll Lock'],
  [173, 'Volume mute'],
  [174, 'Volume down'],
  [175, 'Volume up'],
  [176, 'Next track'],
  [177, 'Previous track'],
  [178, 'Stop media'],
  [179, 'Play/pause'],
  [186, ';'],
  [187, '='],
  [188, ','],
  [189, '-'],
  [190, '.'],
  [191, '/'],
  [192, '`'],
  [219, '['],
  [220, '\\'],
  [221, ']'],
  [222, "'"],
  [226, '<'],
]);

/** Shift, Ctrl, Alt and the Windows or Command keys, which are held with a key, not one. */
const MODIFIERS: ReadonlySet<number> = new Set([16, 17, 18, 91, 92, 224]);

export function keyName(code: number): string {
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return `Num ${String(code - 96)}`;
  if (code >= 112 && code <= 135) return `F${String(code - 111)}`;
  return NAMES.get(code) ?? `Key ${String(code)}`;
}

/** The key and its modifiers, as in `Ctrl + R`; empty without a key. */
export function keyCombination(key: SimulatedKey | undefined): string {
  const code = key?.KeyCode ?? 0;
  if (code === 0) return '';
  const held = (['Ctrl', 'Alt', 'Shift', 'Win'] as const).filter((name) => key?.[name] === true);
  return [...held, keyName(code)].join(' + ');
}

/** The key a press stands for; null for a modifier alone, or a key without a code. */
export function pressedSimulatedKey(event: {
  keyCode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): RecordedKey | null {
  const { keyCode, ctrlKey, altKey, shiftKey, metaKey } = event;
  if (keyCode === 0 || keyCode === 229 || MODIFIERS.has(keyCode)) return null;
  return { KeyCode: keyCode, Win: metaKey, Ctrl: ctrlKey, Alt: altKey, Shift: shiftKey };
}
