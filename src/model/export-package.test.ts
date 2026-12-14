import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { Font } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from './dashboard-files';
import { writeDashboardFolder, writeSimhubdash } from './export-package';
import { parseDashboardFiles } from './parse-package';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const png = (size: number) => new Uint8Array(size).fill(7);

function fontBytes(familyName: string): Uint8Array {
  const font = new Font({
    familyName,
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [],
  });
  return new Uint8Array(font.toArrayBuffer());
}

// Built once: opentype.js writes the current time into the font, so two builds can differ.
const testFont = fontBytes('Test Sans');

const json = (value: unknown) => strToU8(JSON.stringify(value));

const mainJson = {
  Screens: [{ Name: 'Main', Items: [{ $type: T('ImageItem'), Image: 'logo' }] }],
  Images: [{ Name: 'logo', Extension: '.png', Length: 3 }],
};

/** A package whose files sit in the folder `Dash\` of the zip. */
function parsePackage(files: Record<string, Uint8Array>) {
  const read = readSimhubdash(
    zipSync(
      Object.fromEntries(Object.entries(files).map(([path, bytes]) => [`Dash\\${path}`, bytes])),
    ),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.dashboardPackage;
}

const dashboardPackage = parsePackage({
  'Dash.djson': json(mainJson),
  'Dash.djson.metadata': json({ Title: 'Dash', Author: null }),
  'Dash.djson.ressources': zipSync({ 'logo.png': png(3) }),
  'Dash.djson.png': png(1),
  'Widget.djson': json({ Screens: [] }),
  'Widget.djson.carclasses': json([]),
  '_SHFonts/Test.ttf': testFont,
  'JavascriptExtensions/sample.js': strToU8('//'),
});

describe('writeDashboardFolder', () => {
  it('writes every dashboard with its sidecars, the fonts and the kept files', () => {
    const files = Object.fromEntries(
      writeDashboardFolder(dashboardPackage).map((file) => [file.path, file.bytes]),
    );

    expect(Object.keys(files).sort()).toEqual([
      'Dash.djson',
      'Dash.djson.metadata',
      'Dash.djson.png',
      'Dash.djson.ressources',
      'JavascriptExtensions/sample.js',
      'Widget.djson',
      'Widget.djson.carclasses',
      '_SHFonts/Test.ttf',
    ]);
    expect(strFromU8(files['Dash.djson'] ?? new Uint8Array())).toBe(JSON.stringify(mainJson));
    expect(strFromU8(files['Dash.djson.metadata'] ?? new Uint8Array())).toBe(
      '{\r\n  "Title": "Dash",\r\n  "Author": null\r\n}',
    );
    expect(unzipSync(files['Dash.djson.ressources'] ?? new Uint8Array())).toEqual({
      'logo.png': png(3),
    });
    expect(files['_SHFonts/Test.ttf']).toEqual(testFont);
    expect(files['Dash.djson.png']).toEqual(png(1));
  });

  it('writes a .ressources only where there was one, even an empty one', () => {
    const files = writeDashboardFolder(
      parsePackage({
        'Dash.djson': json({ Images: [] }),
        'Widget.djson': json({ Images: [] }),
        'Widget.djson.ressources': zipSync({}),
      }),
    );
    expect(files.map((file) => file.path)).toEqual([
      'Dash.djson',
      'Widget.djson',
      'Widget.djson.ressources',
    ]);
    expect(unzipSync(files[2]?.bytes ?? new Uint8Array())).toEqual({});
  });
});

describe('writeSimhubdash', () => {
  it('zips the folder under its name with \\ separators, and reads back to the same model', () => {
    const bytes = writeSimhubdash(dashboardPackage);

    expect(Object.keys(unzipSync(bytes)).sort()).toEqual([
      'Dash\\Dash.djson',
      'Dash\\Dash.djson.metadata',
      'Dash\\Dash.djson.png',
      'Dash\\Dash.djson.ressources',
      'Dash\\JavascriptExtensions\\sample.js',
      'Dash\\Widget.djson',
      'Dash\\Widget.djson.carclasses',
      'Dash\\_SHFonts\\Test.ttf',
    ]);
    const read = readSimhubdash(bytes);
    if (!read.ok) throw new Error(read.error.message);
    const parsed = parseDashboardFiles(read.files);
    expect(parsed.ok && parsed.dashboardPackage).toEqual(dashboardPackage);
  });
});
