import { readFileSync } from 'node:fs';
import { parse, type FontTables } from 'opentype.js';
import { describe, expect, it, vi } from 'vitest';
import { newItem } from '../model/new-items';
import { faceDescriptors, lineMetrics, loadFonts } from './font-faces';
import { fontFamilyOf } from './font-resolution';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../model/test-fixtures/${name}`, import.meta.url)));

// Variable and italic fonts are covered by font-faces.fixtures.test.ts (Revision Endurance).
describe('faceDescriptors', () => {
  it('reads the weight class of a static font', () => {
    expect(faceDescriptors(fixture('TurretRoad-Regular.ttf'))).toEqual({
      weight: '400',
      style: 'normal',
    });
    expect(faceDescriptors(fixture('TurretRoad-Medium.ttf'))).toEqual({
      weight: '500',
      style: 'normal',
    });
  });

  it('returns null for bytes that are not a font', () => {
    expect(faceDescriptors(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe('lineMetrics', () => {
  const tables = (os2: Partial<NonNullable<FontTables['os2']>>, lineGap: number): FontTables => ({
    head: { unitsPerEm: 2048 },
    hhea: { ascender: 1854, descender: -434, lineGap },
    os2: {
      usWeightClass: 400,
      usWidthClass: 5,
      fsSelection: 0,
      sTypoAscender: 1491,
      sTypoDescender: -431,
      sTypoLineGap: 307,
      usWinAscent: 1854,
      usWinDescent: 434,
      ...os2,
    },
  });

  it('uses the Windows ascent and descent, plus what the hhea line gap adds to them', () => {
    // Arial's tables: WPF gives it a line spacing of 2355 / 2048 ≈ 1.15.
    const metrics = lineMetrics(tables({}, 67));
    expect(metrics?.lineSpacing).toBeCloseTo((1854 + 434 + 67) / 2048, 10);
    expect(metrics?.baseline).toBeCloseTo((1854 + 67 / 2) / 2048, 10);
  });

  it('adds no line gap when the Windows metrics already cover the hhea line', () => {
    const metrics = lineMetrics(tables({ usWinAscent: 1900, usWinDescent: 500 }, 67));
    expect(metrics?.lineSpacing).toBeCloseTo((1900 + 500) / 2048, 10);
    expect(metrics?.baseline).toBeCloseTo(1900 / 2048, 10);
  });

  it('uses the typographic metrics when USE_TYPO_METRICS is set', () => {
    const metrics = lineMetrics(tables({ fsSelection: 1 << 7 }, 67));
    expect(metrics?.lineSpacing).toBeCloseTo((1491 + 431 + 307) / 2048, 10);
    expect(metrics?.baseline).toBeCloseTo((1491 + 307 / 2) / 2048, 10);
  });

  it('reads them from a real font', () => {
    const turretRoad = parse(fixture('TurretRoad-Regular.ttf').buffer).tables;
    // USE_TYPO_METRICS, ascender 850, descender −243, no line gap, 1000 units per em.
    expect(lineMetrics(turretRoad)).toEqual({ baseline: 0.85, lineSpacing: 1.093 });
  });

  it('is null without the tables it needs', () => {
    expect(lineMetrics({ os2: tables({}, 0).os2 })).toBeNull();
  });
});

describe('loadFonts', () => {
  /**
   * A copy of the font with another OS/2 sTypoAscender, so its line metrics differ, and
   * optionally its fsSelection italic bit set.
   */
  function withTypoAscender(bytes: Uint8Array, ascender: number, italic = false): Uint8Array {
    const copy = new Uint8Array(bytes);
    const view = new DataView(copy.buffer);
    const tables = view.getUint16(4);
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16;
      if (String.fromCharCode(...copy.subarray(record, record + 4)) === 'OS/2') {
        const os2 = view.getUint32(record + 8);
        view.setInt16(os2 + 68, ascender);
        if (italic) view.setUint16(os2 + 62, view.getUint16(os2 + 62) | 1);
      }
    }
    return copy;
  }

  const stint = {
    family: 'Stint Ultra Condensed',
    path: 'StintUltraCondensed-Regular.ttf',
    bytes: fixture('StintUltraCondensed-Regular.ttf'),
  };
  const turret = {
    family: 'Turret Road',
    path: 'TurretRoad-Regular.ttf',
    bytes: fixture('TurretRoad-Regular.ttf'),
  };
  const broken = { family: null, path: 'Broken.ttf', bytes: new Uint8Array([1]) };

  it.each([
    { files: [], expected: 'Segoe UI' },
    { files: [stint], expected: 'Stint' },
    { files: [turret, stint], expected: 'Stint' },
    { files: [broken, turret], expected: 'Turret Road' },
    { files: [broken], expected: 'Segoe UI' },
  ])('starts a new text in $expected with font package %#', async ({ files, expected }) => {
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(readonly family: string) {}
        load() {
          return Promise.resolve(this);
        }
      },
    );
    try {
      // @ts-expect-error -- only add() is needed from FontFaceSet
      const fonts = await loadFonts(files, { add: vi.fn() });
      const box = { left: 0, top: 0, width: 100, height: 50 };
      expect(newItem('TextItem', 'Text 1', box, false, fonts.offered).props).toMatchObject({
        Font: expected,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not register an alias over a case-insensitive name-table match', async () => {
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(readonly family: string) {}
        load() {
          return Promise.resolve(this);
        }
      },
    );
    const fontSet = { add: vi.fn() };
    try {
      // Model a second face with a name-table family that collides with the first face's alias.
      const loaded = await loadFonts(
        [
          {
            family: 'D-DIN Condensed',
            path: 'D-DINCondensed-Bold.ttf',
            bytes: fixture('D-DINCondensed-Bold.ttf'),
          },
          {
            family: 'D-Din DinCondensed',
            path: 'TurretRoad-Regular.ttf',
            bytes: fixture('TurretRoad-Regular.ttf'),
          },
        ],
        // @ts-expect-error -- only add() is needed from FontFaceSet
        fontSet,
      );
      expect(loaded.families.get('d-din dincondensed')).toBe('D-Din DinCondensed');
      expect(loaded.faces.map(({ family }) => family)).toEqual(['D-Din DinCondensed']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('registers the derived family of a condensed font as condensed', async () => {
    const registered: [string, string | undefined][] = [];
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(family: string, _: unknown, descriptors: { stretch?: string }) {
          registered.push([family, descriptors.stretch]);
        }
        load() {
          return Promise.resolve(this);
        }
      },
    );
    try {
      const path = 'D-DINCondensed-Bold.ttf';
      await loadFonts(
        [{ family: 'D-DIN Condensed', path, bytes: fixture(path) }],
        // @ts-expect-error -- only add() is needed from FontFaceSet
        { add: vi.fn() },
      );
      expect(registered).toContainEqual(['D-DIN DINCondensed', '75%']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('knows a font only by the name SimHub does, and says which that is', async () => {
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(readonly family: string) {}
        load() {
          return Promise.resolve(this);
        }
      },
    );
    const fontSet = { add: vi.fn() };
    try {
      const loaded = await loadFonts(
        [
          {
            family: 'Stint Ultra Condensed',
            path: 'StintUltraCondensed-Regular.ttf',
            bytes: fixture('StintUltraCondensed-Regular.ttf'),
          },
        ],
        // @ts-expect-error -- only add() is needed from FontFaceSet
        fontSet,
      );
      expect([...loaded.families]).toEqual([['stint', 'Stint']]);
      expect([...loaded.simhubNames]).toEqual([['stint ultra condensed', 'Stint']]);
      expect([...loaded.lineMetrics.keys()]).toEqual(['stint']);
      expect(fontFamilyOf('Stint Ultra Condensed', loaded)).toEqual({
        family: 'sans-serif',
        problems: [
          'Font "Stint Ultra Condensed", a name SimHub does not know the font by (it knows "Stint"); drawn with sans-serif',
        ],
      });
      expect(fontFamilyOf('stint', loaded).problems).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('prefers an upright face to an italic one of weight 400', async () => {
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.resolve(this);
        }
      },
    );
    const fontSet = { add: () => fontSet, delete: () => true };
    const face = (path: string, bytes: Uint8Array) => ({ path, bytes, family: 'Turret Road' });
    // Italic at 400 (0 from Normal by weight) against upright at 500 (100 from Normal).
    const italic = withTypoAscender(fixture('TurretRoad-Regular.ttf'), 950, true);
    const medium = fixture('TurretRoad-Medium.ttf');
    try {
      for (const fonts of [
        [face('Italic.ttf', italic), face('Medium.ttf', medium)],
        [face('Medium.ttf', medium), face('Italic.ttf', italic)],
      ]) {
        // @ts-expect-error -- the stub above is not a whole FontFaceSet
        const loaded = await loadFonts(fonts, fontSet);
        expect(loaded.lineMetrics.get('turret road')?.baseline).toBeCloseTo(0.85, 10);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the line metrics of the face closest to Normal weight and style', async () => {
    // Only what loadFonts uses of the browser's FontFace and FontFaceSet.
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.resolve(this);
        }
      },
    );
    const fontSet = { add: () => fontSet, delete: () => true };
    const face = (path: string, bytes: Uint8Array) => ({ path, bytes, family: 'Turret Road' });
    const regular = fixture('TurretRoad-Regular.ttf');
    const medium = withTypoAscender(fixture('TurretRoad-Medium.ttf'), 950);
    try {
      for (const fonts of [
        [face('Medium.ttf', medium), face('Regular.ttf', regular)],
        [face('Regular.ttf', regular), face('Medium.ttf', medium)],
      ]) {
        // @ts-expect-error -- the stub above is not a whole FontFaceSet
        const loaded = await loadFonts(fonts, fontSet);
        expect(loaded.lineMetrics).toEqual(
          new Map([['turret road', { baseline: 0.85, lineSpacing: 1.093 }]]),
        );
      }
      // @ts-expect-error -- as above
      const mediumOnly = await loadFonts([face('Medium.ttf', medium)], fontSet);
      expect(mediumOnly.lineMetrics.get('turret road')?.baseline).toBeCloseTo(0.95, 10);
      expect(mediumOnly.weights).toEqual(new Map([['turret road', [[500, 500]]]]));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
