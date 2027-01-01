import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  backupsInSimhubdash,
  isDashboardFile,
  readDashboardFolder,
  readSimhubdash,
  type ReadResult,
} from './dashboard-files';

function zip(files: Record<string, string>): Uint8Array {
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])),
  );
}

function folder(files: Record<string, string>) {
  return Object.entries(files).map(([path, text]) => ({ path, bytes: strToU8(text) }));
}

function expectOk(result: ReadResult) {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error.message}`);
  return result.files;
}

const paths = (files: { path: string }[] | undefined) => files?.map((file) => file.path);

describe('readSimhubdash', () => {
  it('splits a package into main dashboard, widgets, sidecars and fonts', () => {
    const files = expectOk(
      readSimhubdash(
        zip({
          'Dash/Dash.djson': '{"main":true}',
          'Dash/Dash.djson.metadata': 'meta',
          'Dash/Dash.djson.ressources': 'images',
          'Dash/Dash.djson.carclasses': '[]',
          'Dash/Dash.djson.png': 'thumb',
          'Dash/Dash.djson.01.png': 'preview 1',
          'Dash/Dash.djson.00.png': 'preview 0',
          'Dash/Widget.djson': '{"widget":true}',
          'Dash/Widget.djson.carclasses': '[]',
          'Dash/_SHFonts/Font.ttf': 'font',
        }),
      ),
    );

    expect(files.folderName).toBe('Dash');
    expect(files.main.name).toBe('Dash');
    expect(new TextDecoder().decode(files.main.djson.bytes)).toBe('{"main":true}');
    expect(files.main.metadata?.path).toBe('Dash.djson.metadata');
    expect(files.main.ressources?.path).toBe('Dash.djson.ressources');
    expect(files.main.carclasses?.path).toBe('Dash.djson.carclasses');
    expect(files.main.thumbnail?.path).toBe('Dash.djson.png');
    expect(paths(files.main.screenPreviews)).toEqual(['Dash.djson.00.png', 'Dash.djson.01.png']);
    expect(files.widgets.map((widget) => widget.name)).toEqual(['Widget']);
    expect(files.widgets[0]?.carclasses?.path).toBe('Widget.djson.carclasses');
    expect(files.widgets[0]?.metadata).toBeUndefined();
    expect(paths(files.fonts)).toEqual(['_SHFonts/Font.ttf']);
    expect(files.otherFiles).toEqual([]);
  });

  it('accepts the backslash separators SimHub writes in its zips', () => {
    const files = expectOk(
      readSimhubdash(zip({ 'Dash\\Dash.djson': '{}', 'Dash\\_SHFonts\\Font.ttf': 'font' })),
    );
    expect(files.main.djson.path).toBe('Dash.djson');
    expect(paths(files.fonts)).toEqual(['_SHFonts/Font.ttf']);
  });

  it('ignores backups and OS junk files', () => {
    const files = expectOk(
      readSimhubdash(
        zip({
          'Dash/Dash.djson': '{}',
          'Dash/_Backups/Dash_b1.djson': '{}',
          'Dash/.DS_Store': '',
          'Dash/_SHFonts/.DS_Store': '',
          'Dash/._Dash.djson': '',
          'Dash/Thumbs.db': '',
          '__MACOSX/Dash/._Dash.djson': '',
        }),
      ),
    );
    expect(files.widgets).toEqual([]);
    expect(files.fonts).toEqual([]);
    expect(files.otherFiles).toEqual([]);
  });

  it('keeps files it does not interpret', () => {
    const files = expectOk(
      readSimhubdash(
        zip({
          'Dash/Dash.djson': '{}',
          'Dash/Gone.djson.carclasses': '[]',
          'Dash/JavascriptExtensions/sample.js': '',
          'Dash/Sub/Nested.djson': '{}',
        }),
      ),
    );
    expect(paths(files.otherFiles)?.sort()).toEqual([
      'Gone.djson.carclasses',
      'JavascriptExtensions/sample.js',
      'Sub/Nested.djson',
    ]);
    expect(files.widgets).toEqual([]);
  });

  it('reports a file that is not a zip', () => {
    const result = readSimhubdash(strToU8('{"not":"a zip"}'));
    expect(result).toMatchObject({ ok: false, error: { kind: 'not-a-zip' } });
  });

  it('reports a zip without a .djson file', () => {
    const result = readSimhubdash(
      zip({ 'Dash/readme.txt': 'hi', 'Dash/_Backups/Dash.djson': '{}' }),
    );
    expect(result).toMatchObject({ ok: false, error: { kind: 'no-dashboard' } });
    if (!result.ok) expect(result.error.message).toContain('"Dash"');
  });

  it('names the folders when several dashboards were zipped together', () => {
    const result = readSimhubdash(zip({ 'A/A.djson': '{}', 'B/B.djson': '{}' }));
    expect(result).toMatchObject({ ok: false, error: { kind: 'no-dashboard' } });
    if (!result.ok)
      expect(result.error.message).toContain('subfolders contain .djson files: "A", "B"');
  });

  it('warns about entries that differ only by path separator and keeps the first', () => {
    const result = readSimhubdash(zip({ 'D/D.djson': 'first', 'D\\D.djson': 'second' }));
    const files = expectOk(result);
    expect(new TextDecoder().decode(files.main.djson.bytes)).toBe('first');
    expect(result).toMatchObject({
      warnings: ['"D/D.djson" appears more than once; only the first copy is used.'],
    });
  });
});

describe('readDashboardFolder', () => {
  it('uses the folder name to find the main dashboard', () => {
    const files = expectOk(
      readDashboardFolder(folder({ 'Dash/Dash.djson': '{}', 'Dash/Other.djson': '{}' })),
    );
    expect(files.main.name).toBe('Dash');
    expect(files.widgets.map((widget) => widget.name)).toEqual(['Other']);
  });

  it('accepts drag-and-drop paths with a leading slash', () => {
    const files = expectOk(readDashboardFolder(folder({ '/Dash/Dash.djson': '{}' })));
    expect(files.folderName).toBe('Dash');
    expect(files.main.djson.path).toBe('Dash.djson');
  });

  it('accepts files without an enclosing folder', () => {
    const files = expectOk(
      readDashboardFolder(folder({ 'Dash.djson': '{}', '_SHFonts/Font.ttf': 'font' })),
    );
    expect(files.folderName).toBeUndefined();
    expect(files.main.name).toBe('Dash');
    expect(paths(files.fonts)).toEqual(['_SHFonts/Font.ttf']);
  });

  it('falls back to the only dashboard with metadata when the folder is renamed', () => {
    const files = expectOk(
      readDashboardFolder(
        folder({
          'source/Dash.djson': '{}',
          'source/Dash.djson.metadata': 'meta',
          'source/Widget.djson': '{}',
        }),
      ),
    );
    expect(files.folderName).toBe('source');
    expect(files.main.name).toBe('Dash');
    expect(files.widgets.map((widget) => widget.name)).toEqual(['Widget']);
  });

  it('reports an ambiguous main dashboard', () => {
    const result = readDashboardFolder(
      folder({
        'source/A.djson': '{}',
        'source/A.djson.metadata': 'meta',
        'source/B.djson': '{}',
        'source/B.djson.metadata': 'meta',
      }),
    );
    expect(result).toMatchObject({ ok: false, error: { kind: 'ambiguous-main' } });
    if (!result.ok) expect(result.error.message).toContain('"A.djson", "B.djson"');
  });

  it('names the dashboard folders when given their parent folder', () => {
    const result = readDashboardFolder(
      folder({ 'DashTemplates/IC-7/IC-7.djson': '{}', 'DashTemplates/ADU5/ADU5.djson': '{}' }),
    );
    expect(result).toMatchObject({ ok: false, error: { kind: 'no-dashboard' } });
    if (!result.ok)
      expect(result.error.message).toBe(
        'No dashboard found directly in "DashTemplates", but these subfolders contain .djson files: "DashTemplates/ADU5", "DashTemplates/IC-7". Open a single dashboard folder or .simhubdash file.',
      );
  });

  it('reports an empty folder', () => {
    expect(readDashboardFolder([])).toMatchObject({ ok: false, error: { kind: 'no-dashboard' } });
  });
});

describe('backupsInSimhubdash', () => {
  it('gives the older copies relative to the dashboard’s folder, if it has one', () => {
    const inFolder = { 'Dash\\Dash.djson': '{}', 'Dash\\_Backups\\Dash_b1.djson': 'old' };
    const without = { 'Dash.djson': '{}', '_Backups/Dash_b1.djson': 'old' };

    for (const files of [inFolder, without]) {
      expect(backupsInSimhubdash(zip(files))).toEqual([
        { path: '_Backups/Dash_b1.djson', bytes: strToU8('old') },
      ]);
    }
    expect(backupsInSimhubdash(strToU8('no zip'))).toEqual([]);
  });
});

describe('isDashboardFile', () => {
  it.each([
    ['Dash.djson', true],
    ['Dash.djson.00.png', true],
    ['_SHFonts/Font.ttf', true],
    ['dash-editor.json', true],
    ['old/dash-editor.json', false],
    ['notes.txt', false],
    ['Dash.djson-old', false],
    ['old/Dash.djson', false],
  ])('%s: %s', (path, expected) => {
    expect(isDashboardFile(path)).toBe(expected);
  });
});
