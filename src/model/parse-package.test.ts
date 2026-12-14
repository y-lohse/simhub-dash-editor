import { strToU8, zipSync } from 'fflate';
import { Font } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { readSimhubdash } from './dashboard-files';
import { parseDashboardFiles, type ParseResult } from './parse-package';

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

function json(value: unknown): Uint8Array {
  return strToU8(JSON.stringify(value));
}

function dashboard(items: unknown[], images: unknown[] = []): Uint8Array {
  return json({ Screens: [{ Name: 'Main', Items: items }], Images: images });
}

/** Parses a package whose files sit in the folder `Dash/`. */
function parsePackage(files: Record<string, Uint8Array>): ParseResult {
  const read = readSimhubdash(
    zipSync(
      Object.fromEntries(Object.entries(files).map(([path, bytes]) => [`Dash/${path}`, bytes])),
    ),
  );
  if (!read.ok) throw new Error(read.error.message);
  return parseDashboardFiles(read.files);
}

function expectOk(result: ParseResult) {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.message}`);
  return result;
}

const paths = (files: { path: string }[]) => files.map((file) => file.path);

describe('parseDashboardFiles', () => {
  it('builds the package: dashboards, metadata, images, fonts and kept files', () => {
    const { dashboardPackage, warnings } = expectOk(
      parsePackage({
        'Dash.djson': dashboard(
          [{ $type: T('ImageItem'), Name: 'logo', Image: 'logo' }],
          [{ Name: 'logo', Extension: '.png', Length: 3 }],
        ),
        'Dash.djson.metadata': json({ Title: 'Dash', Author: null }),
        'Dash.djson.ressources': zipSync({ 'logo.png': png(3) }),
        'Dash.djson.png': png(1),
        'Dash.djson.00.png': png(1),
        'Dash.djson.carclasses': json([]),
        'Widget.djson': dashboard([]),
        '_SHFonts/Test.ttf': fontBytes('Test Sans'),
        'JavascriptExtensions/sample.js': strToU8('//'),
      }),
    );

    expect(warnings).toEqual([]);
    expect(dashboardPackage.folderName).toBe('Dash');
    const { main } = dashboardPackage;
    expect(main.fileName).toBe('Dash.djson');
    expect(main.dashboard.Screens?.[0]?.Items?.[0]?.kind).toBe('ImageItem');
    expect(main.metadata).toEqual({ Title: 'Dash', Author: null });
    expect(main.images).toEqual([{ path: 'logo.png', bytes: png(3) }]);
    expect(dashboardPackage.widgets.map((widget) => widget.fileName)).toEqual(['Widget.djson']);
    expect(dashboardPackage.widgets[0]?.metadata).toBeNull();
    expect(dashboardPackage.fonts).toEqual([
      { path: '_SHFonts/Test.ttf', bytes: fontBytes('Test Sans'), family: 'Test Sans' },
    ]);
    expect(paths(dashboardPackage.otherFiles).sort()).toEqual([
      'Dash.djson.00.png',
      'Dash.djson.carclasses',
      'Dash.djson.png',
      'JavascriptExtensions/sample.js',
    ]);
  });

  it('fails when the main dashboard cannot be read', () => {
    const result = parsePackage({ 'Dash.djson': json({ $id: '1', Screens: { $values: [] } }) });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('legacy-format');
    expect(result.error.message).toContain('"Dash.djson"');
  });

  it('fails when a widget uses the legacy format', () => {
    const result = parsePackage({
      'Dash.djson': dashboard([]),
      'Old.djson': json({ $id: '1', Screens: { $id: '2', $values: [] } }),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('legacy-format');
    expect(result.error.message).toContain('"Old.djson"');
  });

  it('keeps a widget that is not JSON, with its sidecars, and says so', () => {
    const { dashboardPackage, warnings } = expectOk(
      parsePackage({
        'Dash.djson': dashboard([]),
        'Broken.djson': strToU8('{'),
        'Broken.djson.ressources': zipSync({ 'a.png': png(1) }),
      }),
    );

    expect(dashboardPackage.widgets).toEqual([]);
    expect(paths(dashboardPackage.otherFiles).sort()).toEqual([
      'Broken.djson',
      'Broken.djson.ressources',
    ]);
    expect(warnings).toEqual([
      '"Broken.djson" cannot be read: it is not a JSON object. It is kept unchanged.',
    ]);
  });

  it('matches widget file names without regard to case and reports missing ones', () => {
    const { warnings } = expectOk(
      parsePackage({
        'Dash.djson': dashboard([
          {
            $type: T('Layer'),
            Childrens: [
              { $type: T('WidgetItem'), Name: 'found', FileName: 'gauge.DJSON' },
              { $type: T('WidgetItem'), Name: 'lost', FileName: 'Missing.djson' },
            ],
          },
        ]),
        'Gauge.djson': dashboard([{ $type: T('WidgetItem'), FileName: 'Nope.djson' }]),
      }),
    );

    expect(warnings).toEqual([
      'Dash.djson: widget item "lost" uses "Missing.djson", which is not in the dashboard folder.',
      'Gauge.djson: widget item (unnamed) uses "Nope.djson", which is not in the dashboard folder.',
    ]);
  });

  it('reports images that are missing, mis-sized, unlisted or unknown to an item', () => {
    const { dashboardPackage, warnings } = expectOk(
      parsePackage({
        'Dash.djson': dashboard(
          [
            { $type: T('ImageItem'), Name: 'shown', Image: 'ghost' },
            { $type: T('ImageItem'), Name: 'empty', Image: '' },
          ],
          [
            { Name: 'gone', Extension: '.png', Length: 1 },
            { Name: 'big', Extension: '.png', Length: 99 },
            { Extension: '.png' },
          ],
        ),
        'Dash.djson.ressources': zipSync({ 'big.png': png(4), 'extra.png': png(1) }),
      }),
    );

    expect(paths(dashboardPackage.main.images ?? [])).toEqual(['big.png', 'extra.png']);
    expect(warnings).toEqual([
      'Dash.djson: image "gone" is missing: "Dash.djson.ressources" has no "gone.png".',
      'Dash.djson: image "big" is 4 bytes in "Dash.djson.ressources" but Images says 99.',
      'Dash.djson: image 3 in Images has no Name or Extension, so its file cannot be found.',
      'Dash.djson: "extra.png" in "Dash.djson.ressources" is not listed in Images; it is kept unchanged.',
      'Dash.djson: image item "shown" shows "ghost", which is not in Images.',
    ]);
  });

  it('reports images listed when there is no .ressources file', () => {
    const { warnings } = expectOk(
      parsePackage({ 'Dash.djson': dashboard([], [{ Name: 'logo', Extension: '.png' }]) }),
    );
    expect(warnings).toEqual([
      'Dash.djson: image "logo" is missing: there is no "Dash.djson.ressources".',
    ]);
  });

  it('keeps sidecars and fonts it cannot read, and says so', () => {
    const { dashboardPackage, warnings } = expectOk(
      parsePackage({
        'Dash.djson': dashboard([]),
        'Dash.djson.metadata': strToU8('not json'),
        'Dash.djson.ressources': strToU8('not a zip'),
        '_SHFonts/Broken.ttf': strToU8('not a font'),
      }),
    );

    expect(dashboardPackage.main.metadata).toBeNull();
    expect(dashboardPackage.main.images).toBeNull();
    expect(dashboardPackage.fonts.map((font) => font.family)).toEqual([null]);
    expect(paths(dashboardPackage.otherFiles).sort()).toEqual([
      'Dash.djson.metadata',
      'Dash.djson.ressources',
    ]);
    expect(warnings).toEqual([
      '"Dash.djson.metadata" cannot be read: it is not a JSON object. It is kept unchanged.',
      '"Dash.djson.ressources" cannot be read: it is not a zip file. Its images are missing; the file is kept unchanged.',
      '"_SHFonts/Broken.ttf" cannot be read as a font; it is kept unchanged.',
    ]);
  });

  it('names the package after the main dashboard when the files had no folder', () => {
    const read = readSimhubdash(zipSync({ 'Loose.djson': dashboard([]) }));
    if (!read.ok) throw new Error(read.error.message);
    expect(expectOk(parseDashboardFiles(read.files)).dashboardPackage.folderName).toBe('Loose');
  });
});
