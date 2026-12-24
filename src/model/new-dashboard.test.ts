import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from './dashboard';
import { readSimhubdash } from './dashboard-files';
import { setDashboardSetting } from './dashboard-settings';
import { writeSimhubdash } from './export-package';
import { dashboardNameProblem, newDashboard, parseDashboardSize } from './new-dashboard';
import { parseDashboardFiles } from './parse-package';

const options = {
  name: 'Écran d’été',
  width: 800,
  height: 480,
  dashboardId: '11111111-1111-4111-8111-111111111111',
  screenId: '22222222-2222-4222-8222-222222222222',
};

const entries = (bytes: Uint8Array) =>
  Object.entries(unzipSync(bytes)).map(([path, content]) => [path, strFromU8(content)] as const);

function imported(bytes: Uint8Array) {
  const read = readSimhubdash(bytes);
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { ...parsed, warnings: [...read.warnings, ...parsed.warnings] };
}

describe('newDashboard', () => {
  const bytes = writeSimhubdash(newDashboard(options));
  const [djson, metadata] = entries(bytes);

  it('exports the .djson and its .metadata in a folder named after the dashboard', () => {
    expect(entries(bytes).map(([path]) => path)).toEqual([
      'Écran d’été\\Écran d’été.djson',
      'Écran d’été\\Écran d’été.djson.metadata',
    ]);
  });

  it('imports again without warnings and exports the same', () => {
    const again = imported(bytes);

    expect(again.warnings).toEqual([]);
    expect(again.dashboardPackage.folderName).toBe('Écran d’été');
    expect(entries(writeSimhubdash(again.dashboardPackage))).toEqual(entries(bytes));
  });

  it("writes SimHub 9.13's root keys in its order, with their types", () => {
    const root: unknown = JSON.parse(djson?.[1] ?? '');
    if (typeof root !== 'object' || root === null) throw new Error('Not an object');

    expect(
      Object.entries(root).map(([key, value]: [string, unknown]) => [
        key,
        Array.isArray(value) ? 'array' : typeof value,
      ]),
    ).toEqual([
      ['DashboardDebugManager', 'object'],
      ['Version', 'number'],
      ['Id', 'string'],
      ['BaseHeight', 'number'],
      ['BaseWidth', 'number'],
      ['BackgroundColor', 'string'],
      ['Screens', 'array'],
      ['SnapToGrid', 'boolean'],
      ['HideLabels', 'boolean'],
      ['ShowForeground', 'boolean'],
      ['ForegroundOpacity', 'number'],
      ['ShowBackground', 'boolean'],
      ['BackgroundOpacity', 'number'],
      ['ShowBoundingRectangles', 'boolean'],
      ['GridSize', 'number'],
      ['Images', 'array'],
      ['Metadata', 'object'],
      ['ShowOnScreenControls', 'boolean'],
      ['IsOverlay', 'boolean'],
      ['EnableClickThroughOverlay', 'boolean'],
      ['EnableOnDashboardMessaging', 'boolean'],
      ['UseStrictJSIsolation', 'boolean'],
      ['UseStrictJSIsolationWarning', 'boolean'],
    ]);
  });

  it('has one empty screen "Main", shown while driving, in the pits and idle', () => {
    const { dashboard } = newDashboard(options).main;

    expect(dashboard.Id).toBe(options.dashboardId);
    expect(dashboard.Screens).toHaveLength(1);
    expect(dashboard.Screens?.[0]).toMatchObject({
      Name: 'Main',
      ScreenId: options.screenId,
      InGameScreen: true,
      PitScreen: true,
      IdleScreen: true,
      Items: [],
    });
  });

  it('writes the metadata twice, without the nulls inside the .djson', () => {
    const { main } = newDashboard(options);

    expect(main.metadata).toMatchObject({ Title: options.name, Width: 800, Height: 480 });
    expect(main.dashboard.Metadata).toMatchObject({ Title: options.name, Width: 800 });
    expect(metadata?.[1]).toContain('\r\n  "Author": null,\r\n');
    expect(djson?.[1]).not.toContain('null');
  });
});

describe('dashboardNameProblem', () => {
  it.each(['Écran d’été', 'My dash (v2)', 'console', 'COM0', 'a.b', ' leading', 'x'.repeat(80)])(
    'accepts %j',
    (name) => {
      expect(dashboardNameProblem(name)).toBeNull();
    },
  );

  it.each([
    '',
    '   ',
    ...['<', '>', ':', '"', '/', '\\', '|', '?', '*'].map((character) => `a${character}b`),
    'a\tb',
    'a\u0000b',
    'dash.',
    'dash ',
    '..',
    'CON',
    'con',
    'Nul.txt',
    'nul .txt',
    'PRN',
    'aux',
    'COM1',
    'lpt9',
    'COM²',
    'CONIN$',
    '._dash',
    'x'.repeat(81),
  ])('refuses %j', (name) => {
    expect(dashboardNameProblem(name)).not.toBeNull();
  });
});

describe('parseDashboardSize', () => {
  it('takes whole numbers from 1 to 8192', () => {
    expect(['1', ' 800 ', '8192'].map(parseDashboardSize)).toEqual([1, 800, 8192]);
    expect(['0', '8193', '-5', '1.5', '1e3', '', '800px'].map(parseDashboardSize)).toEqual(
      new Array(7).fill(null),
    );
  });
});

describe('fixtures/to-confirm/new-dashboard.simhubdash', () => {
  const path = fileURLToPath(
    new URL('../../fixtures/to-confirm/new-dashboard.simhubdash', import.meta.url),
  );
  // Created, then renamed and filled in, as the settings panel does it.
  const fixture = (): DashboardPackage => {
    const created = newDashboard({
      name: 'New dashboard é',
      width: 800,
      height: 480,
      dashboardId: '5b1f6f0a-9d2e-4a57-8b1c-3f4a2c9e7d10',
      screenId: 'c7a2e4b8-1f3d-4c69-a0e5-8d2b7f6a9c31',
    });
    const fileName = created.main.fileName;
    let result = setDashboardSetting(created, fileName, 'Title', 'New dashboard é (renamed)');
    result = setDashboardSetting(result, fileName, 'Author', 'simhub-dash-editor');
    result = setDashboardSetting(result, fileName, 'Description', 'Made by the editor');
    return setDashboardSetting(result, fileName, 'BackgroundColor', '#FF1E5AA8');
  };

  it('is what the code makes', () => {
    if (process.env['UPDATE_FIXTURE'] !== undefined) {
      writeFileSync(path, writeSimhubdash(fixture()));
    }
    // By content: the zip holds the time it was made.
    expect(entries(new Uint8Array(readFileSync(path)))).toEqual(
      entries(writeSimhubdash(fixture())),
    );
  });
});
