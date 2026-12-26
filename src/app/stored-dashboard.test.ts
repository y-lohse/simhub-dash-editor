import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDefaultLeaderboardField } from '../formula/leaderboard-field';
import { double } from '../formula/values';
import { COPIED_IMAGE, INVALID_VALUES, type DashboardPackage } from '../model/dashboard';
import { readSimhubdash } from '../model/dashboard-files';
import { imageCopies } from '../model/edit-images';
import { writeDashboardFolder } from '../model/export-package';
import { parseDashboardFiles } from '../model/parse-package';
import { withoutIds } from '../model/test-fixtures/without-ids';
import { NO_GUIDES } from './guides';
import { fromStored, toStored } from './stored-dashboard';
import { newTestState, type TestState } from './test-state';

const T = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

function opened() {
  const djson = {
    UndeclaredKey: { b: 1, a: null },
    Screens: [
      {
        Name: 'Main',
        Items: [
          { $type: T('SomethingNew'), Name: 'unknown', Deep: [1, { x: true }] },
          { $type: T('TextItem'), Left: 'twelve', Name: 'invalid' },
        ],
      },
    ],
  };
  const read = readSimhubdash(
    zipSync(
      {
        'Dash\\Dash.djson': strToU8(JSON.stringify(djson)),
        'Dash\\Widget.djson': strToU8('not a dashboard'),
        'Dash\\Dash.djson.png': new Uint8Array([1, 2, 3]),
        'Dash\\notes.txt': strToU8('kept'),
      },
      // Stored entries unzip as views into the zip itself.
      { level: 0 },
    ),
  );
  if (!read.ok) throw new Error(read.error.message);
  const parsed = parseDashboardFiles(read.files);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed;
}

/** As IndexedDB keeps it: a structured clone, which drops symbol keys. */
function saveAndLoad(...record: Parameters<typeof toStored>) {
  const restored = fromStored(structuredClone(toStored(...record)));
  if (!restored.ok) throw new Error(restored.error);
  return restored;
}

describe('a saved dashboard', () => {
  it('keeps undeclared keys, unknown items and invalid values', () => {
    const { dashboardPackage, warnings } = opened();

    const restored = saveAndLoad(dashboardPackage, true, true, newTestState(), NO_GUIDES);

    expect(withoutIds(restored.dashboardPackage)).toEqual(withoutIds(dashboardPackage));
    expect(writeDashboardFolder(restored.dashboardPackage)).toEqual(
      writeDashboardFolder(dashboardPackage),
    );
    const item = restored.dashboardPackage.main.dashboard.Screens?.[0]?.Items?.[1];
    expect(item?.kind === 'TextItem' && item.props[INVALID_VALUES]).toEqual([
      { key: 'Left', value: 'twelve', precedingKey: '$type' },
    ]);
    expect(restored.warnings).toEqual(warnings);
    expect(restored.unexported).toBe(true);
  });

  it('copies no more than each file holds', () => {
    const { files } = toStored(opened().dashboardPackage, false, false, newTestState(), NO_GUIDES);

    for (const { bytes } of files) expect(bytes.buffer.byteLength).toBe(bytes.byteLength);
  });

  it('holds the zipped images of the last save only, and zips a list it has once', () => {
    const { dashboardPackage } = opened();
    const withImages = (name: string) => ({
      ...dashboardPackage,
      main: { ...dashboardPackage.main, images: [{ path: name, bytes: new Uint8Array([1]) }] },
    });
    const zipOf = (saved: DashboardPackage) =>
      toStored(saved, false, false, newTestState(), NO_GUIDES).files.find(
        ({ path }) => path === `${saved.main.fileName}.ressources`,
      )?.bytes;
    const first = withImages('a.png');
    const zip = zipOf(first);
    // An edit that leaves the images, as an undo step of the history is.
    const renamed = { ...first, main: { ...first.main, dashboard: { ...first.main.dashboard } } };
    expect(zipOf(renamed)).toBe(zip);
    zipOf(withImages('b.png'));
    // Nothing kept the first list's zip while another version was saved.
    const again = zipOf(first);
    expect(again).toEqual(zip);
    expect(again).not.toBe(zip);
  });

  it('keeps which images are copies the editor made', () => {
    const { dashboardPackage } = opened();
    const logo = { Name: 'logo', Extension: '.png' };
    const main = {
      ...dashboardPackage.main,
      dashboard: {
        ...dashboardPackage.main.dashboard,
        Images: [{ ...logo, [COPIED_IMAGE]: { addedList: true, addedZip: false } }],
      },
    };
    const stored = toStored({ ...dashboardPackage, main }, false, false, newTestState(), NO_GUIDES);
    const restored = fromStored(structuredClone(stored));
    if (!restored.ok) throw new Error(restored.error);
    expect(imageCopies(restored.dashboardPackage)).toEqual([
      { fileName: main.fileName, name: 'logo', addedList: true, addedZip: false },
    ]);
  });

  it('keeps every kind of test value, the cars, the hardware values and the game state', () => {
    const [first, ...others] = createDefaultLeaderboardField();
    if (first === undefined) throw new Error('No cars');
    const testState: TestState = {
      setValues: new Map([
        ['number', { type: 'number', value: 1.5 }],
        ['boolean', { type: 'boolean', value: true }],
        ['text', { type: 'text', value: 'wet' }],
        ['duration', { type: 'duration', ticks: 901_000_000n }],
        ['now', { type: 'date', now: true }],
        ['date', { type: 'date', now: false, ticks: 638_000_000_000_000_000n }],
      ]),
      field: [{ ...first, gameSpecificData: new Map([['Fuel', double(3)]]) }, ...others],
      setHardware: new Map([['button', { type: 'duration', ticks: 5n }]]),
      gameState: 'inPits',
    };

    const restored = saveAndLoad(opened().dashboardPackage, false, false, testState, NO_GUIDES);

    expect(restored.testState).toEqual(testState);
    expect(restored.unexported).toBe(false);
  });

  it('keeps whether its preview pictures show an earlier version', () => {
    const { dashboardPackage } = opened();
    // Exported after an edit: the pictures drawn then are only in the exported file.
    const saved = (unexported: boolean, old: boolean) =>
      saveAndLoad(dashboardPackage, unexported, old, newTestState(), NO_GUIDES);
    expect(saved(false, true).oldPictures).toBe(true);
    expect(saved(true, false).oldPictures).toBe(false);

    const { oldPictures, ...before } = toStored(
      dashboardPackage,
      true,
      false,
      newTestState(),
      NO_GUIDES,
    );
    expect(oldPictures).toBe(false);
    expect(fromStored(before)).toMatchObject({ ok: true, oldPictures: true });
    expect(fromStored({ ...before, unexported: false })).toMatchObject({ oldPictures: false });
  });

  it('says why it cannot be read', () => {
    const record = toStored(opened().dashboardPackage, false, false, newTestState(), NO_GUIDES);

    expect(fromStored({ ...record, version: 2 })).toEqual({
      ok: false,
      error: 'It was saved by a different version of the editor.',
    });
    expect(fromStored('rubbish')).toEqual({ ok: false, error: 'The saved data is damaged.' });
    expect(fromStored({ ...record, testState: {} })).toEqual({
      ok: false,
      error: 'The saved data is damaged.',
    });
    expect(fromStored({ ...record, files: [] })).toMatchObject({ ok: false });
  });
});
