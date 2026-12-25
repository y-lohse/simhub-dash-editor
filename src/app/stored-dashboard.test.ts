import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDefaultLeaderboardField } from '../formula/leaderboard-field';
import { double } from '../formula/values';
import { COPIED_IMAGE, INVALID_VALUES } from '../model/dashboard';
import { readSimhubdash } from '../model/dashboard-files';
import { imageCopies } from '../model/edit-images';
import { writeDashboardFolder } from '../model/export-package';
import { parseDashboardFiles } from '../model/parse-package';
import { withoutIds } from '../model/test-fixtures/without-ids';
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

    const restored = saveAndLoad(dashboardPackage, true, newTestState());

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
    const { files } = toStored(opened().dashboardPackage, false, newTestState());

    for (const { bytes } of files) expect(bytes.buffer.byteLength).toBe(bytes.byteLength);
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
    const stored = toStored({ ...dashboardPackage, main }, false, newTestState());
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

    const restored = saveAndLoad(opened().dashboardPackage, false, testState);

    expect(restored.testState).toEqual(testState);
    expect(restored.unexported).toBe(false);
  });

  it('says why it cannot be read', () => {
    const record = toStored(opened().dashboardPackage, false, newTestState());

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
