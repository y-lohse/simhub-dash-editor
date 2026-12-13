import { Font } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { readFontFamily } from './font-family';

function fontBytes(familyName: string, preferredFamily?: string): Uint8Array {
  const font = new Font({
    familyName,
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [],
  });
  if (preferredFamily !== undefined) {
    font.names.windows = { ...font.names.windows, preferredFamily: { en: preferredFamily } };
  }
  return new Uint8Array(font.toArrayBuffer());
}

describe('readFontFamily', () => {
  it('reads the family name (name ID 1)', () => {
    expect(readFontFamily(fontBytes('Test Sans'))).toBe('Test Sans');
  });

  it('prefers the typographic family name (name ID 16)', () => {
    expect(readFontFamily(fontBytes('Test Sans Bold', 'Test Sans'))).toBe('Test Sans');
  });

  it('reads a font whose bytes are a view into a larger buffer', () => {
    const font = fontBytes('Test Sans');
    const larger = new Uint8Array(font.length + 8);
    larger.set(font, 4);
    expect(readFontFamily(larger.subarray(4, 4 + font.length))).toBe('Test Sans');
  });

  it('returns null for bytes that are not a font', () => {
    expect(readFontFamily(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
