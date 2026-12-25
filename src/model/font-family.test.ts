import { readFileSync } from 'node:fs';
import { parse } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { deriveWwsFamily, readFontFamily } from './font-family';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url)));

describe('deriveWwsFamily', () => {
  it.each([
    ['D-DINCondensed-Bold.ttf', 'D-DIN DINCondensed'],
    ['TurretRoad-Medium.ttf', undefined],
    ['TurretRoad-Regular.ttf', undefined],
    ['D-DINExp-Italic.ttf', 'D-DIN Exp DINExp'],
    ['StintUltraCondensed-Regular.ttf', 'Stint'],
    // Variable: its own names are "Oxanium ExtraLight" and, typographic, "Oxanium".
    ['Oxanium-VariableFont_wght.ttf', undefined],
  ])('derives the WWS alias of %s', (file, expected) => {
    expect(deriveWwsFamily(parse(fixture(file).buffer).names)?.family).toBe(expected);
  });

  // The names in the files of those families, and the `Font` SimHub wrote where one is known
  // (docs/format/package.md, "Fonts").
  it.each([
    [['Roboto Condensed', 'Bold'], [], 'Roboto', 3, 700],
    [['Roboto Condensed Light', 'Regular'], ['Roboto Condensed', 'Light'], 'Roboto', 3, 300],
    [['Barlow Condensed Light', 'Regular'], ['Barlow Condensed', 'Light'], 'Barlow', 3, 300],
    [
      ['Formula1 Display Regular', 'Regular'],
      ['Formula1', 'Display-Regular'],
      'Formula1 Display',
      null,
      null,
    ],
    [['0Arame', 'Mono'], ['0Arame', 'Mono'], '0Arame Mono', null, null],
    [['Eurostar Black Extended', 'Regular'], [], 'Eurostar', 7, 900],
    [['Archivo Black', 'Regular'], [], 'Archivo', null, 900],
  ] as const)(
    'derives %j, typographic %j',
    ([family, face], [typoFamily, typoFace], expected, widthClass, weight) => {
      const names = {
        windows: {
          fontFamily: { en: family },
          fontSubfamily: { en: face },
          ...(typoFamily === undefined ? {} : { preferredFamily: { en: typoFamily } }),
          ...(typoFace === undefined ? {} : { preferredSubfamily: { en: typoFace } }),
        },
      };
      expect(deriveWwsFamily(names)).toEqual({ family: expected, widthClass, weight });
    },
  );

  it.each([
    [
      ['Roboto Light', 'Regular'],
      ['Roboto', 'Light'],
    ],
    [
      ['Segoe UI Semibold', 'Italic'],
      ['Segoe UI', 'Semibold Italic'],
    ],
    [['Ultra', 'Regular'], []],
  ] as const)('leaves %j, typographic %j, as it is', ([family, face], [typoFamily, typoFace]) => {
    const names = {
      windows: {
        fontFamily: { en: family },
        fontSubfamily: { en: face },
        ...(typoFamily === undefined ? {} : { preferredFamily: { en: typoFamily } }),
        ...(typoFace === undefined ? {} : { preferredSubfamily: { en: typoFace } }),
      },
    };
    expect(deriveWwsFamily(names)).toBeNull();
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
    ).toEqual({ family: 'D-DIN Condensed', widthClass: 2, weight: 700 });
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
