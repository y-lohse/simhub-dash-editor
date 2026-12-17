import { readFileSync } from 'node:fs';
import { parse } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { deriveWwsFamily, readFontFamily } from './font-family';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url)));

describe('deriveWwsFamily', () => {
  it.each([
    ['D-DINCondensed-Bold.ttf', 'D-DIN DINCondensed'],
    ['TurretRoad-Medium.ttf', null],
    ['TurretRoad-Regular.ttf', null],
    ['D-DINExp-Italic.ttf', 'D-DIN Exp DINExp'],
  ])('derives the WWS alias of %s', (file, expected) => {
    expect(deriveWwsFamily(parse(fixture(file).buffer).names)).toBe(expected);
  });

  it('does not derive an alias when ID 21 already supplies a WWS family', () => {
    const { names } = parse(fixture('D-DINCondensed-Bold.ttf').buffer);
    expect(
      deriveWwsFamily({ ...names, windows: { ...names.windows, wwsFamily: { en: 'D-DIN' } } }),
    ).toBeNull();
  });

  it('strips a compound stretch before a standalone one and removes only one stretch', () => {
    const { names } = parse(fixture('D-DINCondensed-Bold.ttf').buffer);
    expect(
      deriveWwsFamily({
        ...names,
        windows: {
          ...names.windows,
          fontFamily: { en: 'D-DIN Extra Condensed' },
          fontSubfamily: { en: 'Condensed-Bold' },
        },
      }),
    ).toBe('D-DIN Condensed');
  });
});

describe('readFontFamily', () => {
  it('reads the family name (name ID 1)', () => {
    expect(readFontFamily(fixture('TurretRoad-Regular.ttf'))).toBe('Turret Road');
  });

  it('prefers the typographic family name (name ID 16)', () => {
    // Its family name (name ID 1) is "Turret Road Medium".
    expect(readFontFamily(fixture('TurretRoad-Medium.ttf'))).toBe('Turret Road');
  });

  it('reads a font whose bytes are a view into a larger buffer', () => {
    const font = fixture('TurretRoad-Regular.ttf');
    const larger = new Uint8Array(font.length + 8);
    larger.set(font, 4);
    expect(readFontFamily(larger.subarray(4, 4 + font.length))).toBe('Turret Road');
  });

  it('returns null for bytes that are not a font', () => {
    expect(readFontFamily(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
