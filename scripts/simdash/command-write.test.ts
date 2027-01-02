import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { png } from '../../src/model/test-fixtures/pictures';
import { command } from './command';
import { writeChanges } from './command-write';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, renameSync: vi.fn(fs.renameSync), linkSync: vi.fn(fs.linkSync) };
});
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  homedir: () => home,
}));
let dir: string;
let home: string;
let folder: string;
let main: string;
const create = { op: 'create', name: 'Dash', width: 400, height: 200 };
const add = { op: 'addItem', kind: 'TextItem', name: 'Speed' };
const raw = ' { "BaseWidth":400, "BaseHeight":200, "Screens":[{"Name":"Main","Items":[]}] }\n';
const editor = ' {"version":1,"guides":{"Dial.djson":{"#1":{"x":[12]}}},"future":true}\n';
const untouched = {
  'Dial.djson': raw,
  notes: 'hello',
  '.hidden': 'private',
  '_Backups/a.djson': 'older',
  'dash-editor.json': editor,
};
function batch(...changes: unknown[]) {
  const path = join(dir, 'changes.json');
  writeFileSync(path, JSON.stringify(changes));
  return path;
}
function seed() {
  mkdirSync(folder);
  writeFileSync(main, raw);
}
function backupOf(result: Awaited<ReturnType<typeof command>>) {
  if ('error' in result) throw new Error(result.error);
  const path = result.text.split('Backup: ')[1]?.split('\n')[0];
  if (!path) throw new Error('No backup reported.');
  expect(path.startsWith(home)).toBe(true);
  expect(result.data).toMatchObject({ backup: path });
  return path;
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'simdash-save-'));
  home = join(dir, 'home');
  vi.stubEnv('XDG_DATA_HOME', home);
  vi.stubEnv('LOCALAPPDATA', home);
  folder = join(dir, 'Dash');
  main = join(folder, 'Dash.djson');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

it.each(['folder', 'archive'])('creates and edits a real %s', async (kind) => {
  const path = kind === 'folder' ? folder : `${folder}.simhubdash`;
  expect(await command(['run', path, batch(create, add)])).toMatchObject({
    data: { backup: null },
  });
  const file = kind === 'folder' ? main : path;
  if (process.platform !== 'win32') chmodSync(file, 0o664);
  const original = readFileSync(file);
  const saved = backupOf(await command(['set', path, 'Speed', 'Left', '37', '--json']));
  if (process.platform !== 'win32') {
    expect(statSync(file).mode & 0o777).toBe(0o664);
    expect(statSync(saved).mode & 0o077).toBe(0);
  }
  expect(unzipSync(readFileSync(saved))[`originals/${basename(file)}`]).toEqual(
    new Uint8Array(original),
  );
  expect(await command(['show', path, '--screen', '0'])).toHaveProperty(
    'text',
    expect.stringContaining('37'),
  );
});

it('refuses the third of five without saving the prefix', async () => {
  seed();
  const file = batch(
    add,
    { op: 'addScreen' },
    { op: 'set', item: 'Speed', setting: 'Width', value: -1 },
    { op: 'addScreen' },
    { op: 'addScreen' },
  );
  const result = await command(['run', folder, file]);
  expect(readFileSync(main, 'utf8')).toBe(raw);
  expect(existsSync(home)).toBe(false);
  expect(result).toHaveProperty('error', expect.stringMatching(/^Change 3:/));
});

it('warns when a fixed value is masked by a formula without removing it', async () => {
  seed();
  const text = { op: 'set', item: 'Speed', setting: 'Text' };
  backupOf(await command(['run', folder, batch(add, { ...text, formula: '[SpeedKmh]' })]));
  const args = ['set', folder, 'Speed', 'Text', '"fixed"'];
  for (const flags of [['--dry-run'], []]) {
    const result = await command([...args, ...flags]);
    expect(result.warnings?.join(' ')).toMatch(/Speed.*Text.*formula.*null/i);
  }
  expect(readFileSync(main, 'utf8')).toContain('[SpeedKmh]');
  expect(readFileSync(main, 'utf8')).toContain('fixed');
  const clear = batch({ ...text, formula: null }, { ...text, value: 'visible' });
  expect(await command(['run', folder, clear])).toMatchObject({ warnings: [] });
});

it('refuses a bad formula unless explicitly allowed', async () => {
  seed();
  const args = [
    'run',
    folder,
    batch(add, { op: 'set', item: 'Speed', setting: 'Left', formula: '1+' }),
  ];
  const result = await command(args);
  expect(readFileSync(main, 'utf8')).toBe(raw);
  expect(result).toHaveProperty('error', expect.stringContaining('Formula error'));
  backupOf(await command([...args, '--allow-errors']));
  expect(readFileSync(main, 'utf8')).toContain('1+');
});

it.each(['folder', 'archive'])('keeps untouched bytes in a %s', async (kind) => {
  const path = kind === 'folder' ? folder : `${folder}.simhubdash`;
  if (kind === 'folder') {
    seed();
    mkdirSync(join(folder, '_Backups'));
    for (const [name, text] of Object.entries(untouched)) writeFileSync(join(folder, name), text);
  } else
    writeFileSync(
      path,
      zipSync(
        Object.fromEntries(
          Object.entries({ 'Dash.djson': raw, ...untouched }).map(([name, text]) => [
            `Dash/${name}`,
            strToU8(text),
          ]),
        ),
      ),
    );
  backupOf(await command(['run', path, batch(add)]));
  const members = kind === 'archive' ? unzipSync(readFileSync(path)) : null;
  for (const [name, text] of Object.entries(untouched))
    expect(
      members ? members[`Dash/${name}`] : new Uint8Array(readFileSync(join(folder, name))),
    ).toEqual(strToU8(text));
});

it('moves guides and backs up deleted files before a case-only rename', async () => {
  seed();
  writeFileSync(join(folder, 'Dial.djson'), raw);
  if (process.platform !== 'win32') chmodSync(join(folder, 'Dial.djson'), 0o640);
  writeFileSync(join(folder, 'dash-editor.json'), editor);
  const saved = backupOf(
    await command([
      'run',
      folder,
      batch({ op: 'renameWidget', widget: 'Dial.djson', name: 'dial' }),
    ]),
  );
  expect(readdirSync(folder).sort()).toEqual(['Dash.djson', 'dash-editor.json', 'dial.djson']);
  expect(JSON.parse(readFileSync(join(folder, 'dash-editor.json'), 'utf8'))).toMatchObject({
    guides: { 'dial.djson': { '#1': { x: [12] } } },
    future: true,
  });
  const files = unzipSync(readFileSync(saved));
  expect(readFileSync(join(folder, 'dial.djson'), 'utf8')).toBe(raw);
  if (process.platform !== 'win32')
    expect(statSync(join(folder, 'dial.djson')).mode & 0o777).toBe(0o640);
  expect(files['originals/Dial.djson']).toEqual(strToU8(raw));
  expect(files['originals/dash-editor.json']).toEqual(strToU8(editor));
});

it.each(['folder', 'archive'])(
  'creates widget files in a %s and backs up a deleted one',
  async (kind) => {
    const path = kind === 'folder' ? folder : `${folder}.simhubdash`;
    writeFileSync(join(dir, 'flag.png'), png(5, 4));
    const members = (): Record<string, Uint8Array> =>
      kind === 'folder'
        ? Object.fromEntries(
            readdirSync(folder).map((name) => [
              name,
              new Uint8Array(readFileSync(join(folder, name))),
            ]),
          )
        : Object.fromEntries(
            Object.entries(unzipSync(readFileSync(path))).map(([name, bytes]) => [
              name.replace(/^Dash[\\/]/, ''),
              bytes,
            ]),
          );
    const widget = 'Dial.djson';
    const made = await command([
      'run',
      path,
      batch(
        create,
        { op: 'addWidget', name: 'Dial', width: 100, height: 50 },
        { op: 'addPicture', widget, file: 'flag.png' },
        { op: 'setScreen', widget, setting: 'Background', value: 'flag' },
        { op: 'duplicateWidget', widget, name: 'Other' },
      ),
    ]);
    expect(made).not.toHaveProperty('error');
    const before = members();
    const pictures = `${widget}.ressources`;
    expect(Object.keys(before)).toEqual(
      expect.arrayContaining([widget, pictures, 'Other.djson', 'Other.djson.ressources']),
    );
    const archive = kind === 'archive' ? new Uint8Array(readFileSync(path)) : undefined;
    const saved = backupOf(await command(['run', path, batch({ op: 'deleteWidget', widget })]));
    const after = members();
    expect(Object.keys(after).filter((name) => name.startsWith('Dial'))).toEqual([]);
    for (const name of Object.keys(after)) expect(after[name], name).toEqual(before[name]);
    const kept = unzipSync(readFileSync(saved));
    if (archive) expect(kept['originals/Dash.simhubdash']).toEqual(archive);
    else
      for (const name of [widget, pictures])
        expect(kept[`originals/${name}`]).toEqual(before[name]);
  },
);

it.each(['folder', 'archive'])('rejects same-size same-time races in a %s', async (kind) => {
  const path = kind === 'folder' ? folder : `${folder}.simhubdash`;
  if (kind === 'folder') seed();
  else writeFileSync(path, zipSync({ 'Dash\\Dash.djson': strToU8(raw) }));
  const file = kind === 'folder' ? main : path;
  const outside = readFileSync(file);
  outside[0] = 42;
  const time = new Date(1700000000000);
  utimesSync(file, time, time);
  const result = await command(['run', path, batch(add)], (snapshot, after) => {
    writeFileSync(file, outside);
    utimesSync(file, time, time);
    expect(statSync(file).mtimeMs).toBe(time.getTime());
    return writeChanges(snapshot, after);
  });
  expect(readFileSync(file)).toEqual(outside);
  expect(result).toHaveProperty('error', expect.stringContaining('changed'));
});

it('never overwrites a concurrent creation at publication', async () => {
  const path = `${folder}.simhubdash`;
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  vi.mocked(linkSync).mockImplementationOnce((source, target) => {
    writeFileSync(target, 'outside');
    fs.linkSync(source, target);
  });
  expect(await command(['run', path, batch(create)])).toHaveProperty('error');
  expect(readFileSync(path, 'utf8')).toBe('outside');
});

it('writes nothing on backup failure', async () => {
  seed();
  writeFileSync(home, 'not a directory');
  const result = await command(['run', folder, batch(add)]);
  expect(readFileSync(main, 'utf8')).toBe(raw);
  expect(readdirSync(folder)).toEqual(['Dash.djson']);
  expect(result).toHaveProperty('error');
});

it('rolls back earlier files if publishing the main file fails', async () => {
  seed();
  writeFileSync(join(folder, 'Dial.djson'), raw);
  vi.mocked(renameSync).mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  const result = await command([
    'run',
    folder,
    batch({ op: 'renameWidget', widget: 'Dial.djson', name: 'Other' }, add),
  ]);
  expect(result).toHaveProperty('error', expect.stringMatching(/disk full.*Backup:/s));
  expect(readdirSync(folder).sort()).toEqual(['Dash.djson', 'Dial.djson']);
  expect(readFileSync(main, 'utf8')).toBe(raw);
});

it('rejects symlink escapes, traversal and ambiguous archive names', async () => {
  seed();
  symlinkSync(dir, join(folder, '_SHFonts'), 'junction');
  expect(await command(['run', folder, batch(add)])).toHaveProperty('error');
  if (process.platform !== 'win32') {
    const unsafe = join(dir, '..\\escape.simhubdash');
    writeFileSync(unsafe, zipSync({ 'Dash/Dash.djson': strToU8(raw) }));
    expect(await command(['run', unsafe, batch(add)])).toHaveProperty(
      'error',
      expect.stringContaining('Unsafe path'),
    );
  }
  for (const name of ['Dash/../escape', 'Dash/dash.djson', 'Dash\\Dash.djson']) {
    const path = `${folder}.simhubdash`;
    const bytes = zipSync({ 'Dash/Dash.djson': strToU8(raw), [name]: strToU8(raw) });
    writeFileSync(path, bytes);
    expect(await command(['run', path, batch(add)])).toHaveProperty('error');
    expect(new Uint8Array(readFileSync(path))).toEqual(bytes);
  }
});

it('retains twenty backups without removing unrelated files', async () => {
  seed();
  const first = backupOf(await command(['run', folder, batch(add)]));
  const directory = dirname(first);
  writeFileSync(join(directory, 'other.zip'), 'mine');
  for (let n = 1; n <= 20; n++)
    backupOf(await command(['set', folder, 'Speed', 'Left', String(n)]));
  expect(existsSync(first)).toBe(false);
  expect(readdirSync(directory)).toHaveLength(21);
  expect(readFileSync(join(directory, 'other.zip'), 'utf8')).toBe('mine');
});

it('rechecks the next target after publishing a widget and leaves outside edits alone', async () => {
  seed();
  const widget = join(folder, 'Dial.djson');
  writeFileSync(widget, raw);
  if (process.platform !== 'win32') chmodSync(widget, 0o660);
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  vi.mocked(renameSync).mockImplementationOnce((source, target) => {
    expect(target).toBe(widget);
    fs.renameSync(source, target);
    writeFileSync(main, 'outside');
  });
  const result = await command(['run', folder, batch({ ...add, widget: 'Dial.djson' }, add)]);
  expect(readFileSync(main, 'utf8')).toBe('outside');
  expect(readFileSync(widget, 'utf8')).toBe(raw);
  if (process.platform !== 'win32') expect(statSync(widget).mode & 0o777).toBe(0o660);
  expect(result).toHaveProperty('error', expect.stringContaining('Backup:'));
});

it('refuses backups inside the dashboard without creating directories', async () => {
  seed();
  home = join(folder, 'home');
  vi.stubEnv('XDG_DATA_HOME', home);
  vi.stubEnv('LOCALAPPDATA', home);
  expect(await command(['run', folder, batch(add)])).toHaveProperty(
    'error',
    expect.stringContaining('overlaps'),
  );
  expect(readdirSync(folder)).toEqual(['Dash.djson']);
});

it('leaves an existing destination alone when it appeared during create', async () => {
  const result = await command(['run', folder, batch(create)], (snapshot, after) => {
    mkdirSync(folder);
    return writeChanges(snapshot, after);
  });
  expect(result).toHaveProperty('error');
  expect(readdirSync(folder)).toEqual([]);
});
