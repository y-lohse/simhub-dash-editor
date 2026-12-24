import { describe, expect, it } from 'vitest';
import { itemShortcut, shortcutLabel } from './item-shortcuts';

const keys = (key: string, more: object = {}) => ({
  key,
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

  it('is written as the platform writes it', () => {
    expect(shortcutLabel('duplicate', 'mac')).toBe('⌘D');
    expect(shortcutLabel('paste', 'windows')).toBe('Ctrl+V');
    expect(shortcutLabel('delete', 'mac')).toBe('⌫');
    expect(shortcutLabel('delete', 'other')).toBe('Del');
  });
});
