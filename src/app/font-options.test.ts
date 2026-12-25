import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FontFile } from '../model/dashboard';
import { firstTicks, fontOptions } from './font-options';
import type { GoogleFile } from './google-fonts';

const file = (fileName: string, min: number, max = min, italic = false): GoogleFile => ({
  fileName,
  weights: [min, max],
  italic,
});
const held = (path: string, fixture: string): FontFile => ({
  path: `_SHFonts/${path}`,
  family: 'Turret Road',
  bytes: new Uint8Array(
    readFileSync(new URL(`../model/test-fixtures/${fixture}`, import.meta.url)),
  ),
});
const ticks = (files: readonly GoogleFile[], fonts: readonly FontFile[] = []) => [
  ...firstTicks(fontOptions(files, fonts)),
];

describe('fontOptions', () => {
  it('names and sorts the weights', () => {
    const files = [
      file('BoldItalic', 700, 700, true),
      file('All', 100, 900),
      file('Italic', 400, 400, true),
      file('Semi', 600),
      file('Odd', 450),
      file('Regular', 400),
    ];
    expect(fontOptions(files, []).map(({ label }) => label)).toEqual([
      'Upright, all weights from Thin to Black',
      'Regular',
      'Italic',
      'Weight 450',
      'SemiBold',
      'Bold italic',
    ]);
  });

  it('finds what the dashboard holds by its file name or its weight, and keeps the rest', () => {
    const options = fontOptions(
      // Google calls it 200, the file says something else.
      [file('TurretRoad-ExtraLight.ttf', 200), file('Regular.ttf', 400), file('Bold.ttf', 700)],
      [
        held('turretroad-extralight.TTF', 'TurretRoad-Regular.ttf'),
        held('other name.ttf', 'TurretRoad-Regular.ttf'),
        held('medium.ttf', 'TurretRoad-Medium.ttf'),
      ],
    );
    expect(
      options.map(({ label, held: fonts, source }) => [label, fonts.length, source !== null]),
    ).toEqual([
      ['ExtraLight', 1, true],
      ['Regular', 2, true],
      ['Medium (medium.ttf)', 1, false],
      ['Bold', 0, true],
    ]);
  });
});

describe('firstTicks', () => {
  it('ticks Regular and Bold where they are', () => {
    expect(
      ticks([file('L', 300), file('R', 400), file('B', 700), file('I', 400, 400, true)]),
    ).toEqual(['R', 'B']);
    expect(ticks([file('B', 700), file('L', 300)])).toEqual(['B']);
  });

  it('ticks a file with both weights alone', () => {
    expect(ticks([file('R', 400), file('All', 200, 800), file('B', 700)])).toEqual(['All']);
  });

  it('ticks the nearest one without either', () => {
    expect(ticks([file('T', 100), file('L', 300)])).toEqual(['L']);
    expect(ticks([file('I', 400, 400, true)])).toEqual(['I']);
  });

  it('ticks what the dashboard holds', () => {
    const medium = held('medium.ttf', 'TurretRoad-Medium.ttf');
    expect(ticks([file('R.ttf', 400), file('M.ttf', 500)], [medium])).toEqual(['M.ttf']);
  });
});
