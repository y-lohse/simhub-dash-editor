import { describe, expect, it } from 'vitest';
import { historyShortcut, platformOf, type Platform } from './use-history-keys';

const press = (platform: Platform, key: string, ...held: ('ctrl' | 'meta' | 'shift' | 'alt')[]) =>
  historyShortcut(
    {
      key,
      ctrlKey: held.includes('ctrl'),
      metaKey: held.includes('meta'),
      shiftKey: held.includes('shift'),
      altKey: held.includes('alt'),
    },
    platform,
  );

describe('historyShortcut', () => {
  it('takes Cmd on a Mac and Ctrl elsewhere', () => {
    expect(press('mac', 'z', 'meta')).toBe('undo');
    expect(press('mac', 'z', 'meta', 'shift')).toBe('redo');
    expect(press('mac', 'z', 'ctrl')).toBeNull();
    for (const platform of ['windows', 'other'] as const) {
      expect(press(platform, 'z', 'ctrl')).toBe('undo');
      expect(press(platform, 'Z', 'ctrl', 'shift')).toBe('redo');
      expect(press(platform, 'z', 'meta')).toBeNull();
    }
  });

  it('redoes with Ctrl+Y on Windows only', () => {
    expect(press('windows', 'y', 'ctrl')).toBe('redo');
    expect(press('other', 'y', 'ctrl')).toBeNull();
    expect(press('mac', 'y', 'meta')).toBeNull();
  });

  it('goes by the letter, also with Caps Lock', () => {
    expect(press('windows', 'Z', 'ctrl')).toBe('undo');
    // The key left of X on AZERTY, where QWERTY has Z.
    expect(press('windows', 'w', 'ctrl')).toBeNull();
  });

  it('is nothing without the command key, or with Alt', () => {
    expect(press('windows', 'z')).toBeNull();
    expect(press('windows', 'z', 'ctrl', 'alt')).toBeNull();
    expect(press('mac', 'z', 'meta', 'alt')).toBeNull();
  });
});

describe('platformOf', () => {
  it('reads the user agent', () => {
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('mac');
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(platformOf('Mozilla/5.0 (X11; Linux x86_64)')).toBe('other');
  });
});
