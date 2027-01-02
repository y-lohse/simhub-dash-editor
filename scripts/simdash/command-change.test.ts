import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newDashboard } from '../../src/model/new-dashboard';
import { writeDashboardFolder, writeSimhubdash } from '../../src/model/export-package';
import { png } from '../../src/model/test-fixtures/pictures';
import { command } from './command';
import type { Writer } from './command-change';

let dir: string;
let folder: string;
const create = { op: 'create', name: 'Dash', width: 800, height: 480 };
const add = { op: 'addItem', kind: 'TextItem', name: 'Speed' };
const pkg = newDashboard({
  ...create,
  dashboardId: crypto.randomUUID(),
  screenId: crypto.randomUUID(),
});
function batch(changes: unknown) {
  const file = join(dir, 'changes.json');
  writeFileSync(file, JSON.stringify(changes));
  return file;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'simdash changes '));
  folder = join(dir, 'Dash');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it.each(['run', 'add', 'set', 'move', 'delete'])(
  'shows %s help before reading the dashboard',
  async (name) => {
    const result = await command([name, '--help']);
    expect(result).toHaveProperty('text', expect.stringContaining(`Example: simdash ${name}`));
    expect(result).toHaveProperty('text', expect.stringContaining('--dry-run'));
  },
);

it('previews creation and refuses real writes by default', async () => {
  const file = batch([
    create,
    add,
    { op: 'set', item: 'Speed', setting: 'Text', formula: '[SpeedKmh]' },
  ]);
  const write = vi.fn<Writer>();
  const args = ['run', folder, file];
  const result = await command([...args, '--dry-run', '--json'], write);
  expect(result).toMatchObject({
    data: { dryRun: true, changes: 3, operations: { create: 1, addItem: 1, set: 1 }, backup: null },
  });
  expect(write).not.toHaveBeenCalled();
  expect(await command(args)).toHaveProperty('error', expect.stringContaining('--dry-run'));
  expect(existsSync(folder)).toBe(false);
});

it.each(['folder', 'archive'])(
  'passes original %s bytes and the complete edit to the writer exactly once',
  async (kind) => {
    const path = kind === 'folder' ? folder : `${folder}.simhubdash`;
    const bytes = writeSimhubdash(pkg);
    if (kind === 'folder') {
      mkdirSync(folder);
      for (const file of writeDashboardFolder(pkg))
        writeFileSync(join(folder, file.path), file.bytes);
      writeFileSync(join(folder, '.hidden'), 'ignored');
    } else writeFileSync(path, bytes);
    const write = vi.fn<Writer>(() => Promise.resolve({ backup: 'outside' }));
    const changes = batch([add, { op: 'set', item: 'Speed', setting: 'Left', value: 42 }]);
    const result = await command(['run', path, changes], write);
    expect(result).toMatchObject({ data: { backup: 'outside', dryRun: false, changes: 2 } });
    expect(write).toHaveBeenCalledTimes(1);
    const [snapshot, after] = write.mock.calls[0] ?? [];
    expect(snapshot?.kind).toBe(kind);
    expect(snapshot?.path).toBe(path);
    expect(snapshot?.before?.dashboardPackage.main.dashboard.Screens?.[0]?.Items).toEqual([]);
    expect(after?.dashboardPackage.main.dashboard.Screens?.[0]?.Items?.[0]?.props).toMatchObject({
      Name: 'Speed',
      Left: 42,
    });
    if (kind === 'archive') expect(snapshot?.files).toEqual([{ path: 'Dash.simhubdash', bytes }]);
    else
      expect(snapshot?.files.map((file) => file.path).sort()).toEqual([
        'Dash.djson',
        'Dash.djson.metadata',
      ]);
  },
);

it('indexes invalid changes and limits allow-errors to formulas', async () => {
  const write = vi.fn<Writer>();
  const formula = { op: 'set', item: 'Speed', setting: 'Left', formula: '1+' };
  const args = ['run', folder, batch([create, add, formula])];
  expect(await command(args, write)).toHaveProperty(
    'error',
    expect.stringMatching(/^Change 3: Formula error/),
  );
  const allowed = await command([...args, '--allow-errors', '--dry-run'], write);
  expect(allowed).toHaveProperty('text', expect.stringContaining('error:'));
  batch([create, add, { op: 'set', item: 'Speed', setting: 'Width', value: -1 }]);
  expect(await command([...args, '--allow-errors'], write)).toHaveProperty(
    'error',
    expect.stringMatching(/^Change 3: Width/),
  );
  expect(write).not.toHaveBeenCalled();
  writeFileSync(join(dir, 'changes.json'), '[');
  expect(await command(args)).toHaveProperty('error', expect.stringContaining('Invalid JSON'));
});

it('resolves resources beside the changes file and refuses escapes and missing files', async () => {
  const assets = join(dir, 'assets');
  mkdirSync(assets);
  const picture = png(4, 3);
  writeFileSync(join(assets, 'lamp.png'), picture);
  writeFileSync(
    join(assets, 'local.ttf'),
    readFileSync('src/model/test-fixtures/TurretRoad-Regular.ttf'),
  );
  const args = [
    'run',
    folder,
    batch([
      create,
      { op: 'addPicture', file: 'assets/lamp.png' },
      { op: 'addFont', file: 'assets/local.ttf' },
      add,
    ]),
  ];
  const write = vi.fn<Writer>(() => Promise.resolve({ backup: null }));
  expect(await command(args, write)).not.toHaveProperty('error');
  const call = write.mock.calls[0];
  expect(call?.[0].before).toBeNull();
  expect(call?.[1].dashboardPackage.main.images?.[0]?.bytes).toEqual(picture);
  expect(call?.[1].dashboardPackage.main.dashboard.Screens?.[0]?.Items?.[0]?.props).toMatchObject({
    Font: 'Turret Road',
  });
  for (const file of ['missing.png', join(assets, 'lamp.png')]) {
    batch([create, { op: 'addPicture', file }]);
    expect(await command(args, write)).toHaveProperty(
      'error',
      expect.stringMatching(/^Change 2: cannot read resource/),
    );
  }
  expect(write).toHaveBeenCalledTimes(1);
});

it('excludes existing findings across renames and shifted paths, but keeps a new copy', async () => {
  mkdirSync(folder);
  const file = join(folder, 'Dash.djson');
  const type = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models.RectangleItem, SimHub.Plugins';
  const rect = { $type: type, Name: 'Outside', Left: 900, Top: 0, Width: 10, Height: 10 };
  const original = JSON.stringify({
    BaseWidth: 800,
    BaseHeight: 480,
    Screens: [{ Name: 'Main', Items: [{ ...rect, Left: 0, Name: 'Inside' }, rect] }],
  });
  writeFileSync(file, original);
  const changes = [
    { op: 'deleteItems', items: ['Inside'] },
    { op: 'renameItem', item: 'Outside', name: 'Renamed' },
    { op: 'renameScreen', name: 'Other' },
  ];
  const result = await command(['run', folder, batch(changes), '--dry-run']);
  expect(result).toMatchObject({ data: { findings: [] } });
  const copied = await command([
    'run',
    folder,
    batch([...changes, { op: 'duplicateItems', items: ['0'] }]),
    '--dry-run',
  ]);
  expect(copied).toMatchObject({ data: { findings: [{ path: '1', severity: 'note' }] } });
  expect(readFileSync(file, 'utf8')).toBe(original);
});

it('uses the same change validation for single item commands', async () => {
  const source = `${folder}.simhubdash`;
  const seed = vi.fn<Writer>((_, after) => {
    writeFileSync(source, writeSimhubdash(after.dashboardPackage));
    return Promise.resolve({ backup: null });
  });
  await command(['run', source, batch([create, add])], seed);
  const before = readFileSync(source);
  for (const args of [
    ['add', source, 'EllipseItem', '--name', 'Lamp'],
    ['set', source, 'Speed', 'FontSize', '64'],
    ['set', source, 'Speed', 'Text', '"test"'],
    ['set', source, 'Speed', 'Text', '--formula', '[Gear]'],
    ['move', source, 'Speed', '40', '80'],
    ['delete', source, 'Speed', '--screen', 'Main'],
  ]) {
    expect(await command([...args, '--dry-run'])).toHaveProperty(
      'text',
      expect.stringContaining('Dry run'),
    );
  }
  expect(await command(['set', source, 'Speed', 'Width', 'false', '--dry-run'])).toHaveProperty(
    'error',
    expect.stringContaining('Width'),
  );
  expect(readFileSync(source)).toEqual(before);
});
