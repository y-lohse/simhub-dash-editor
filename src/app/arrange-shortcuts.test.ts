import { describe, expect, it } from 'vitest';
import { arrangeShortcut } from './arrange-shortcuts';
import { itemShortcut } from './item-shortcuts';

const press = (key: string, code: string, held: Partial<KeyboardEvent> = {}) => ({
  key,
  code,
  altKey: true,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...held,
});

describe('arrangeShortcut', () => {
  it.each([
    ['å', 'KeyA', 'left'],
    ['∂', 'KeyD', 'right'],
    ['∑', 'KeyW', 'top'],
    ['ß', 'KeyS', 'bottom'],
    ['˙', 'KeyH', 'centre'],
    ['√', 'KeyV', 'middle'],
  ])('goes by the key when Option types %s', (key, code, expected) => {
    expect(arrangeShortcut(press(key, code))).toBe(expected);
  });

  it('goes by the letter where the layout types one', () => {
    // AZERTY on Windows: the key labelled A is where QWERTY has Q.
    expect(arrangeShortcut(press('a', 'KeyQ'))).toBe('left');
    expect(arrangeShortcut(press('q', 'KeyA'))).toBeNull();
  });

  it('wants Alt alone', () => {
    expect(arrangeShortcut(press('a', 'KeyA', { altKey: false }))).toBeNull();
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      expect(arrangeShortcut(press('a', 'KeyA', held))).toBeNull();
    }
  });

  it('takes no key of the item shortcuts', () => {
    for (const code of ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyH', 'KeyV']) {
      expect(itemShortcut(press('å', code), 'mac')).toBeNull();
    }
  });
});
