import { readFileSync } from 'node:fs';
import { parse, type FontTables } from 'opentype.js';
import { describe, expect, it, vi } from 'vitest';
import { faceDescriptors, lineMetrics, loadFonts } from './font-faces';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../model/test-fixtures/${name}`, import.meta.url)));

// Variable and italic fonts are covered by font-faces.corpus.test.ts (Revision Endurance).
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
  /** A copy of the font with another OS/2 sTypoAscender, so its line metrics differ. */
  function withTypoAscender(bytes: Uint8Array, ascender: number): Uint8Array {
    const copy = new Uint8Array(bytes);
    const view = new DataView(copy.buffer);
    const tables = view.getUint16(4);
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16;
      if (String.fromCharCode(...copy.subarray(record, record + 4)) === 'OS/2') {
        view.setInt16(view.getUint32(record + 8) + 68, ascender);
      }
    }
    return copy;
  }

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
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
