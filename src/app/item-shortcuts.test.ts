import { describe, expect, it } from 'vitest';
import { itemShortcut, shortcutLabel } from './item-shortcuts';

const keys = (key: string, more: object = {}) => ({
  key,
  code: '',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...more,
});

describe('itemShortcut', () => {
  it('takes Cmd on a Mac and Ctrl elsewhere, by the letter typed', () => {
    expect(itemShortcut(keys('c', { metaKey: true }), 'mac')).toBe('copy');
    expect(itemShortcut(keys('X', { ctrlKey: true }), 'windows')).toBe('cut');
    expect(itemShortcut(keys('v', { ctrlKey: true }), 'other')).toBe('paste');
    expect(itemShortcut(keys('d', { ctrlKey: true }), 'other')).toBe('duplicate');
    expect(itemShortcut(keys('d', { ctrlKey: true }), 'mac')).toBeNull();
    expect(itemShortcut(keys('c', { metaKey: true }), 'windows')).toBeNull();
    expect(itemShortcut(keys('c'), 'other')).toBeNull();
  });

  it('takes Delete and Backspace alone, and nothing with Shift or Alt', () => {
    expect(itemShortcut(keys('Delete'), 'mac')).toBe('delete');
    expect(itemShortcut(keys('Backspace'), 'other')).toBe('delete');
    expect(itemShortcut(keys('Backspace', { ctrlKey: true }), 'other')).toBeNull();
    expect(itemShortcut(keys('Delete', { shiftKey: true }), 'other')).toBeNull();
    expect(itemShortcut(keys('c', { ctrlKey: true, shiftKey: true }), 'other')).toBeNull();
    expect(itemShortcut(keys('v', { ctrlKey: true, altKey: true }), 'windows')).toBeNull();
  });

  it('takes the bracket typed, with whatever the keyboard needs to type it', () => {
    expect(itemShortcut(keys(']'), 'other')).toBe('front');
    expect(itemShortcut(keys('['), 'mac')).toBe('back');
    expect(itemShortcut(keys(']', { metaKey: true }), 'mac')).toBe('forward');
    expect(itemShortcut(keys('[', { ctrlKey: true }), 'windows')).toBe('backward');
    // French AZERTY on a Mac: Alt + Shift.
    expect(itemShortcut(keys(']', { altKey: true, shiftKey: true }), 'mac')).toBe('front');
    expect(itemShortcut(keys(']', { altKey: true, metaKey: true }), 'mac')).toBe('forward');
    // AltGr, which Windows reports as Ctrl + Alt.
    expect(itemShortcut(keys(']', { ctrlKey: true, altKey: true }), 'windows')).toBe('front');
    expect(itemShortcut(keys('[', { ctrlKey: true }), 'mac')).toBeNull();
    expect(itemShortcut(keys('[', { metaKey: true }), 'windows')).toBeNull();
    // What Shift makes of the bracket on a US keyboard.
    expect(itemShortcut(keys('}', { ctrlKey: true, shiftKey: true }), 'other')).toBeNull();
  });

  it('is written as the platform writes it', () => {
    expect(shortcutLabel('duplicate', 'mac')).toBe('⌘D');
    expect(shortcutLabel('paste', 'windows')).toBe('Ctrl+V');
    expect(shortcutLabel('delete', 'mac')).toBe('⌫');
    expect(shortcutLabel('delete', 'other')).toBe('Del');
    expect(shortcutLabel('front', 'mac')).toBe(']');
    expect(shortcutLabel('backward', 'mac')).toBe('⌘[');
    expect(shortcutLabel('forward', 'windows')).toBe('Ctrl+]');
  });
});

describe('grouping keys', () => {
  const g = (key: string, more: object) => keys(key, { code: 'KeyG', ...more });

  it('takes Cmd/Ctrl with G, Shift and Alt', () => {
    expect(itemShortcut(g('g', { metaKey: true }), 'mac')).toBe('group');
    expect(itemShortcut(g('G', { ctrlKey: true, shiftKey: true }), 'windows')).toBe('ungroup');
    expect(itemShortcut(g('g', { ctrlKey: true, altKey: true }), 'other')).toBe('layer');
    expect(itemShortcut(g('g', {}), 'mac')).toBeNull();
    expect(
      itemShortcut(g('g', { ctrlKey: true, shiftKey: true, altKey: true }), 'other'),
    ).toBeNull();
  });

  it('knows the key when Option or AltGr types another character', () => {
    expect(itemShortcut(g('©', { metaKey: true, altKey: true }), 'mac')).toBe('layer');
    expect(itemShortcut(g('ŋ', { ctrlKey: true, altKey: true }), 'windows')).toBe('layer');
    // A layout with another letter on that key.
    expect(itemShortcut(g('i', { metaKey: true, altKey: true }), 'mac')).toBeNull();
    expect(itemShortcut(g('i', { metaKey: true }), 'mac')).toBeNull();
  });

  it('is written as the platform writes it', () => {
    expect(shortcutLabel('layer', 'mac')).toBe('⌥⌘G');
    expect(shortcutLabel('ungroup', 'windows')).toBe('Ctrl+Shift+G');
  });
});
