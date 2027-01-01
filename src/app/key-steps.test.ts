import { describe, expect, it } from 'vitest';
import { keySteps } from './key-steps';

const press = (key: string, held: Partial<Parameters<typeof keySteps>[0]> = {}) =>
  keySteps({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...held });

describe('keySteps', () => {
  it('is 1 up or down, and 10 with Shift', () => {
    expect(press('ArrowUp')).toBe(1);
    expect(press('ArrowDown')).toBe(-1);
    expect(press('ArrowUp', { shiftKey: true })).toBe(10);
    expect(press('ArrowDown', { shiftKey: true })).toBe(-10);
  });

  it('leaves other keys and the browser’s chords alone', () => {
    expect(press('ArrowLeft')).toBeNull();
    expect(press('a')).toBeNull();
    for (const held of ['altKey', 'ctrlKey', 'metaKey'] as const) {
      expect(press('ArrowUp', { [held]: true })).toBeNull();
    }
  });
});
