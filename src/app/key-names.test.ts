import { describe, expect, it } from 'vitest';
import { keyCombination, pressedSimulatedKey } from './key-names';

const press = { keyCode: 82, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

describe('a recorded key', () => {
  it('takes the key code and what is held with it, Cmd and Windows as Win', () => {
    const recorded = { KeyCode: 82, Win: false, Ctrl: false, Alt: false, Shift: false };
    expect(pressedSimulatedKey({ ...press, ctrlKey: true })).toEqual({ ...recorded, Ctrl: true });
    expect(pressedSimulatedKey({ ...press, altKey: true })).toEqual({ ...recorded, Alt: true });
    expect(pressedSimulatedKey({ ...press, shiftKey: true })).toEqual({ ...recorded, Shift: true });
    expect(pressedSimulatedKey({ ...press, metaKey: true })).toEqual({ ...recorded, Win: true });
  });

  it('is nothing for a modifier alone, or a key without a code', () => {
    for (const keyCode of [0, 16, 17, 18, 91, 229]) {
      expect(pressedSimulatedKey({ ...press, keyCode })).toBeNull();
    }
  });

  it('is written by name, with its modifiers', () => {
    expect(keyCombination({ KeyCode: 82, Ctrl: true, Shift: true })).toBe('Ctrl + Shift + R');
    expect(keyCombination({ KeyCode: 112 })).toBe('F1');
    expect(keyCombination({ KeyCode: 0, Ctrl: true })).toBe('');
  });
});
