import { describe, expect, it, vi } from 'vitest';
import { digest } from './digest';
import { compareWithDisk, reopenedPlace, unsavedChanges, type KnownFile } from './known-files';
import { placeOf, type DiskFile, type OutputFile } from './place';
import { folder } from './test-fixtures/folder';

const bytes = (text: string) => new TextEncoder().encode(text);

const onDisk = (path: string, text: string, lastModified = 1): DiskFile => ({
  path,
  lastModified,
  size: text.length,
  read: vi.fn(() => Promise.resolve(bytes(text))),
});
const known = async (path: string, text: string, content: string | null = `model of ${text}`) =>
  ({
    path,
    lastModified: 1,
    size: text.length,
    digest: await digest(bytes(text)),
    content,
  }) satisfies KnownFile;
const output = (path: string, content: string): OutputFile => ({
  path,
  content,
  bytes: () => Promise.resolve(bytes(content)),
});

const all = () => true;

describe('compareWithDisk', () => {
  it('reads only files with another time or size', async () => {
    const same = onDisk('a', 'one');
    const touched = onDisk('b', 'two', 9);
    const files = [await known('a', 'one'), await known('b', 'two')];

    const compared = await compareWithDisk([same, touched], files, [], all);

    expect(same.read).not.toHaveBeenCalled();
    expect(touched.read).toHaveBeenCalledOnce();
    expect(compared.changedOutside).toBe(false);
    // The new time is known from now on.
    expect(compared.known).toEqual([files[0], { ...files[1], lastModified: 9 }]);
  });

  it('finds files changed, added and deleted by another program', async () => {
    const files = [await known('a', 'one')];
    const outside = async (disk: DiskFile[]) =>
      (await compareWithDisk(disk, files, [], all)).changedOutside;

    expect(await outside([onDisk('a', 'one')])).toBe(false);
    expect(await outside([onDisk('a', 'other')])).toBe(true);
    expect(await outside([onDisk('a', 'one'), onDisk('b', 'new')])).toBe(true);
    expect(await outside([])).toBe(true);
  });

  it('marks what the user may overwrite, and what is not part of the dashboard', async () => {
    const files = [await known('a', 'one'), await known('notes', 'x', null)];

    const compared = await compareWithDisk(
      [onDisk('a', 'other'), onDisk('b', 'new'), onDisk('notes', 'changed')],
      files,
      [],
      all,
    );

    expect(compared.known.map(({ path, content }) => [path, content])).toEqual([
      ['a', ''],
      ['b', null],
      ['notes', null],
    ]);
  });

  it('leaves files that are not the dashboard’s as another program left them', async () => {
    const dashboards = (path: string) => path === 'a';
    const files = [await known('a', 'one'), await known('notes', 'x'), await known('gone', 'y')];
    const disk = [onDisk('a', 'one'), onDisk('notes', 'edited'), onDisk('added', 'z')];

    const compared = await compareWithDisk(disk, files, [], dashboards);

    expect(compared.changedOutside).toBe(false);
    const outputs = [
      output('a', 'model of one'),
      output('notes', 'model of x'),
      output('gone', 'model of y'),
      // The editor's own of the same name as one that was added.
      output('added', 'mine'),
    ];
    expect(unsavedChanges(outputs, compared.known, dashboards)).toEqual({
      writes: [],
      removals: [],
    });
  });

  it('knows the files of its own save that did not end', async () => {
    const files = [await known('a', 'one'), await known('b', 'two'), await known('gone', 'x')];
    const planned = [
      { path: 'a', digest: await digest(bytes('new one')), content: 'new model' },
      { path: 'b', digest: await digest(bytes('new two')), content: 'other model' },
      { path: 'c', digest: await digest(bytes('three')), content: 'third model' },
      { path: 'gone', digest: null, content: '' },
    ];

    const compared = await compareWithDisk(
      [onDisk('a', 'new one', 2), onDisk('b', 'two'), onDisk('c', '')],
      files,
      planned,
      all,
    );

    expect(compared.changedOutside).toBe(false);
    expect(compared.known.map(({ path, content }) => [path, content])).toEqual([
      ['a', 'new model'],
      ['b', 'model of two'],
      // Begun, so it is written again or deleted.
      ['c', ''],
    ]);
  });
});

it('does not rewrite a saved file when the editor now writes the same dashboard differently', async () => {
  const place = placeOf(folder);
  const path = 'Dash.djson';
  const written = (text: string) => ({
    folderName: folder.name,
    main: path,
    files: [{ path, bytes: bytes(text) }],
  });
  const old = '{"BaseWidth":800}\n';
  const restored = written('{"BaseWidth":800}');
  const saved = await known(path, old, await digest(bytes(old)));
  const reopened = await reopenedPlace(
    place,
    { handle: folder, known: [saved], planned: [] },
    written(old),
    restored,
  );

  const changes = (outputs: OutputFile[]) =>
    unsavedChanges(outputs, reopened.known, place.isDashboards);
  expect(changes(await place.outputs(restored))).toEqual({ writes: [], removals: [] });
  const edited = await place.outputs(written('{"BaseWidth":900}'));
  expect(changes(edited).writes).toEqual(edited);
});

describe('unsavedChanges', () => {
  it('writes what differs and removes only what was part of the dashboard', async () => {
    const files = [
      await known('same', 's', 'same'),
      await known('changed', 'c', 'before'),
      await known('deleted', 'd', 'deleted'),
      await known('notes', 'n', null),
    ];

    const { writes, removals } = unsavedChanges(
      [output('same', 'same'), output('changed', 'after'), output('new', 'new')],
      files,
      all,
    );

    expect(writes.map(({ path }) => path)).toEqual(['changed', 'new']);
    expect(removals).toEqual(['deleted']);
  });
});
