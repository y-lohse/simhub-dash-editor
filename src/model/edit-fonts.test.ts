import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage, FontFile, Item } from './dashboard';
import {
  changeFonts,
  deleteFont,
  fontFamilies,
  fontNameOf,
  fontPath,
  listFonts,
  type FontChange,
} from './edit-fonts';
import { readFontFamily } from './font-family';
import { fontInfo } from './font-info';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url)));
const REGULAR = fixture('TurretRoad-Regular.ttf');
const MEDIUM = fixture('TurretRoad-Medium.ttf');
const STINT = fixture('StintUltraCondensed-Regular.ttf');
const OXANIUM = fixture('Oxanium-VariableFont_wght.ttf');

const font = (name: string, bytes: Uint8Array): FontFile => ({
  path: `_SHFonts/${name}`,
  bytes,
  family: readFontFamily(bytes),
});

/** "Stint Ultra Condensed" with "Extra" in its names. */
function stintExtraCondensed(): Uint8Array {
  const copy = new Uint8Array(STINT);
  // Names are UTF-16, big-endian.
  const utf16 = (word: string) => Array.from(word, (letter) => [0, letter.charCodeAt(0)]).flat();
  const from = utf16('Ultra');
  for (let i = 0; i < copy.length - from.length; i++) {
    if (from.every((byte, k) => copy[i + k] === byte)) copy.set(utf16('Extra'), i);
  }
  return copy;
}

const text = (Name: string, props: Record<string, unknown>): Item => ({
  kind: 'TextItem',
  props: {
    $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.TextItem, SimHub.Plugins',
    Name,
    ...props,
  },
});
const file = (fileName: string, Items: Item[]): DashboardFile => ({
  fileName,
  dashboard: { Screens: [{ Name: 'Main', Items }] },
  metadata: null,
  images: null,
});
const dashboard = (fonts: FontFile[], items: Item[] = [], widget: Item[] = []) =>
  ({
    folderName: 'Dash',
    main: file('Dash.djson', items),
    widgets: [file('Widget.djson', widget)],
    fonts,
    otherFiles: [{ path: 'notes.txt', bytes: new Uint8Array([1]) }],
  }) satisfies DashboardPackage;

const licence = { kind: 'OFL', bytes: new Uint8Array([79]) } as const;
const adding = (...add: FontChange['add']): FontChange => ({ remove: [], add, licence });
const paths = ({ fonts, otherFiles }: DashboardPackage) =>
  [...fonts, ...otherFiles].map(({ path }) => path);

describe('fontInfo', () => {
  it('reads a plain, a condensed and a variable font', () => {
    expect(fontInfo(MEDIUM)).toEqual({
      family: 'Turret Road',
      simhubFamily: 'Turret Road',
      weights: [500, 500],
      italic: false,
    });
    expect(fontInfo(STINT)).toMatchObject({
      family: 'Stint Ultra Condensed',
      simhubFamily: 'Stint',
    });
    expect(fontInfo(OXANIUM)).toMatchObject({
      family: 'Oxanium',
      simhubFamily: 'Oxanium',
      weights: [200, 800],
    });
    expect(fontInfo(new Uint8Array([0, 1, 0, 0]))).toBeNull();
  });
});

describe('fontFamilies', () => {
  it('has one entry for the files of a family, named as SimHub looks it up', () => {
    const fonts = [font('a.ttf', REGULAR), font('c.ttf', STINT), font('b.ttf', MEDIUM)];
    expect(
      fontFamilies(fonts).map(({ family, name, joined, files }) => [
        family,
        name,
        joined,
        files.length,
      ]),
    ).toEqual([
      ['Turret Road', 'Turret Road', null, 2],
      ['Stint Ultra Condensed', 'Stint', null, 1],
    ]);
  });

  it('names two families that SimHub joins each by its own name', () => {
    const extra = stintExtraCondensed();
    expect(fontInfo(extra)).toMatchObject({
      family: 'Stint Extra Condensed',
      simhubFamily: 'Stint',
    });
    const fonts = [font('ultra.ttf', STINT), font('extra.ttf', extra)];
    expect(fontFamilies(fonts).map(({ name, joined }) => [name, joined])).toEqual([
      ['Stint Ultra Condensed', 'Stint'],
      ['Stint Extra Condensed', 'Stint'],
    ]);
    const uses = (Font: string) =>
      listFonts(dashboard(fonts, [text('one', { Font })])).map((entry) => entry.uses.length);
    expect(uses('Stint Extra Condensed')).toEqual([0, 1]);
    // Either could be drawn.
    expect(uses('Stint')).toEqual([1, 1]);
  });

  it('lists a file that cannot be read by its name', () => {
    const broken = font('Broken.ttf', new Uint8Array([1, 2]));
    expect(fontFamilies([broken])).toEqual([
      { family: 'Broken.ttf', name: 'Broken.ttf', joined: null, files: [broken], readable: false },
    ]);
  });
});

describe('listFonts', () => {
  it('counts the uses in every file, container and formula, whatever the case', () => {
    const group: Item = {
      kind: 'GroupItem',
      props: {
        $type: 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.GroupItem, SimHub.Plugins',
        Name: 'group',
        Childrens: [text('inner', { Font: 'turret road' })],
      },
    };
    const bound = text('bound', {
      Font: 'Arial',
      Bindings: {
        Font: {
          kind: 'Formula',
          props: { Mode: 2, Formula: { Expression: "if([a] > 1, 'Turret Road', 'Stint')" } },
        },
      },
    });
    const opaque: Item = { kind: 'Opaque', props: { $type: 'New', Name: 'new', Font: 'Stint' } };
    const [road, stint] = listFonts(
      dashboard(
        [font('a.ttf', REGULAR), font('c.ttf', STINT)],
        [group, text('says', { Text: 'Turret Road' }), bound],
        [text('own', { Font: 'Stint Ultra Condensed' }), opaque],
      ),
    );
    expect(road?.uses.map(({ place }) => place)).toEqual([
      'Dash.djson › Main › “group” › “inner” › Font',
      'Dash.djson › Main › “bound” › Font formula',
    ]);
    expect(stint?.uses.map(({ place, formula }) => [place, formula])).toEqual([
      ['Dash.djson › Main › “bound” › Font formula', true],
      ['Widget.djson › Main › “own” › Font', false],
      ['Widget.djson › Main › “new” › Font', false],
    ]);
  });
});

describe('fontPath', () => {
  it.each([
    ['TurretRoad-Bold.ttf', '_SHFonts/TurretRoad-Bold.ttf'],
    ['Oxanium[wght].ttf', '_SHFonts/Oxanium-VariableFont_wght.ttf'],
    ['Roboto-Italic[wdth,wght].ttf', '_SHFonts/Roboto-Italic-VariableFont_wdth,wght.ttf'],
    ['../../evil.ttf', '_SHFonts/evil.ttf'],
    ['..\\..\\con.ttf', '_SHFonts/con font.ttf'],
    ['<img src=x onerror=1>.ttf', '_SHFonts/img src=x onerror=1.ttf'],
    ['.ttf', '_SHFonts/font.ttf'],
  ])('keeps %s as %s', (name, path) => {
    expect(fontPath(name)).toBe(path);
  });
});

describe('changeFonts', () => {
  const before = dashboard([font('Other.ttf', STINT)]);

  it('adds the files with their licence, sharing the bytes', () => {
    const after = changeFonts(
      before,
      adding(
        { path: 'TurretRoad-Regular.ttf', bytes: REGULAR },
        { path: 'TurretRoad-Medium.ttf', bytes: MEDIUM },
      ),
    );
    expect(paths(after)).toEqual([
      '_SHFonts/Other.ttf',
      '_SHFonts/TurretRoad-Regular.ttf',
      '_SHFonts/TurretRoad-Medium.ttf',
      'notes.txt',
      'Turret Road OFL.txt',
    ]);
    expect(after.fonts[1]?.bytes).toBe(REGULAR);
    expect(after.fonts[1]?.family).toBe('Turret Road');
    expect(after.main).toBe(before.main);
    expect(paths(before)).toEqual(['_SHFonts/Other.ttf', 'notes.txt']);
  });

  it('adds nothing twice, and gives other bytes under a taken name a number', () => {
    const once = changeFonts(before, adding({ path: 'A.ttf', bytes: REGULAR }));
    expect(changeFonts(once, adding({ path: 'A.ttf', bytes: new Uint8Array(REGULAR) }))).toBe(once);
    const both = changeFonts(once, adding({ path: 'a.ttf', bytes: MEDIUM }));
    expect(paths(both)).toEqual([
      '_SHFonts/Other.ttf',
      '_SHFonts/A.ttf',
      '_SHFonts/a 2.ttf',
      'notes.txt',
      'Turret Road OFL.txt',
    ]);
  });

  it('swaps weights in one change, and takes the licence out with the last file', () => {
    const regular = changeFonts(before, adding({ path: 'R.ttf', bytes: REGULAR }));
    const medium = changeFonts(regular, {
      remove: ['_SHFonts/R.ttf'],
      add: [{ path: 'M.ttf', bytes: MEDIUM }],
      licence,
    });
    expect(paths(medium)).toEqual([
      '_SHFonts/Other.ttf',
      '_SHFonts/M.ttf',
      'notes.txt',
      'Turret Road OFL.txt',
    ]);
    const [, road] = fontFamilies(medium.fonts);
    if (road === undefined) throw new Error('Not listed');
    expect(deleteFont(medium, road)).toEqual(before);
  });
});

describe('fontNameOf', () => {
  it('gives the name SimHub looks the new font up by', () => {
    const { fonts } = changeFonts(
      dashboard([]),
      adding({ path: 'S.ttf', bytes: STINT }, { path: 'O.ttf', bytes: OXANIUM }),
    );
    expect(fontNameOf(fonts, STINT)).toBe('Stint');
    expect(fontNameOf(fonts, OXANIUM)).toBe('Oxanium');
    expect(fontNameOf(fonts, REGULAR)).toBeNull();
  });
});
