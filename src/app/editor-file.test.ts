import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { changeFonts } from '../model/edit-fonts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { EDITOR_FILE } from '../model/dashboard-files';
import { deleteScreen, duplicateScreen } from '../model/edit-screens';
import { renameWidget } from '../model/edit-widgets';
import { writeDashboardFolder, writeSimhubdash } from '../model/export-package';
import type * as browserStore from './browser-store';
import { takeEditorFile, withEditorFile } from './editor-file';
import { createFileSaver, type FileSaver, type FileStatus } from './file-saver';
import {
  copyGuides,
  guidesOf,
  newGuide,
  NO_GUIDES,
  screenIdentities,
  toStoredGuides,
  withGuide,
  type Guides,
} from './guides';
import { redone, undone } from './history';
import { openPlace } from './known-files';
import { loadFolder, loadSimhubdash } from './load-dashboard';
import {
  changeDocument,
  editDocument,
  editGuides,
  filePicturesAreOld,
  hasUnexportedChanges,
  markExported,
  newDocument,
  packageForFiles,
  reloadedDocument,
  savedPackage,
  withDrawnPictures,
  type OpenDocument,
} from './open-document';
import { placeOf } from './place';
import { saveInBrowser } from './save-in-browser';
import type { StoredDashboard } from './stored-dashboard';
import { Disk, unzipped, zipped } from './test-fixtures/disk';
import { restore } from './use-saving';

const browser = vi.hoisted((): { record: StoredDashboard | undefined } => ({ record: undefined }));
vi.mock('./browser-store', (): typeof browserStore => ({
  readSaved: () => Promise.resolve(browser.record),
  writeSaved: (record) => {
    browser.record = record;
    return Promise.resolve();
  },
}));
// There are no workers in Node.
vi.mock('./zip-in-worker', async () => {
  const { zipDashboardFolder } = await import('../model/export-package');
  return {
    zipInWorker: (...args: Parameters<typeof zipDashboardFolder>) =>
      Promise.resolve(zipDashboardFolder(...args)),
  };
});

const DASH = 'Dash.djson';
const WIDGET = 'Widget.djson';
const PACKED = 'Dash.simhubdash';

/** Laid out as the editor would not write it. */
const djson = (...ids: readonly (string | undefined)[]) =>
  JSON.stringify({ Screens: ids.map((ScreenId) => ({ ScreenId, Items: [] })) }, null, 1);

const editorFile = (guides: unknown, others: object = {}) =>
  JSON.stringify({ version: 1, guides, ...others });

/** Written by hand. */
const AT_5 = editorFile({ [DASH]: { a: { x: [5] } } });

type Places = Record<string, string[][]>;

/** Where the guides of each screen are, by file. */
function places(dashboardPackage: DashboardPackage, guides: Guides): Places {
  return Object.fromEntries(
    [dashboardPackage.main, ...dashboardPackage.widgets].map(({ fileName }) => [
      fileName,
      screenIdentities(dashboardPackage, fileName).map((identity) =>
        guidesOf(guides, identity).map(({ axis, at }) => `${axis} ${String(at)}`),
      ),
    ]),
  );
}
const placesIn = ({ history: { present } }: OpenDocument) =>
  places(present.dashboardPackage, present.guides);

function load(files: Record<string, string>) {
  const loaded = loadFolder(
    Object.entries(files).map(([path, text]) => ({ path: `Dash/${path}`, bytes: strToU8(text) })),
  );
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded;
}

/** The editor's file as written for the document; undefined when it has none. */
function written(document: OpenDocument): string | undefined {
  const files = writeDashboardFolder(savedPackage(document));
  const own = files.filter(({ path }) => path === EDITOR_FILE);
  expect(own.length).toBeLessThan(2);
  return own[0] && strFromU8(own[0].bytes);
}

const addGuide = (
  document: OpenDocument,
  at: number,
  {
    axis = 'x',
    fileName = DASH,
    screen = 0,
  }: { axis?: 'x' | 'y'; fileName?: string; screen?: number } = {},
): OpenDocument => {
  const identity = screenIdentities(document.history.present.dashboardPackage, fileName)[screen];
  if (identity === undefined) throw new Error('No such screen');
  const edit = (guides: Guides) => withGuide(guides, identity, newGuide(axis, at));
  return editGuides(document, document.id, edit) ?? document;
};
const withoutGuides = (document: OpenDocument) =>
  editGuides(document, document.id, () => NO_GUIDES) ?? document;
const undo = (document: OpenDocument) => changeDocument(document, document.id, undone) ?? document;
const edited = (document: OpenDocument, edit: (before: DashboardPackage) => DashboardPackage) =>
  editDocument(document, document.id, edit) ?? document;

describe('the editor’s file', () => {
  it('is written with a stable order, a line for each screen', () => {
    let document = newDocument(
      1,
      load({ [DASH]: djson('b', 'a'), [WIDGET]: djson('a'), 'A.djson': djson('a') }),
    );
    document = addGuide(document, 400);
    document = addGuide(document, 100);
    document = addGuide(document, 240, { axis: 'y' });
    document = addGuide(document, -7, { axis: 'y', screen: 1 });
    document = addGuide(document, 1, { fileName: WIDGET });
    document = addGuide(document, 2, { fileName: 'A.djson' });

    // Dash names the folder, so it is the main file; the names are sorted all the same.
    expect(written(document)).toBe(`{
  "version": 1,
  "guides": {
    "A.djson": {
      "a": { "x": [2], "y": [] }
    },
    "Dash.djson": {
      "b": { "x": [100, 400], "y": [240] },
      "a": { "x": [], "y": [-7] }
    },
    "Widget.djson": {
      "a": { "x": [1], "y": [] }
    }
  }
}
`);
  });

  it('gives the guides back, and is then no file of the package', () => {
    const files = { [DASH]: djson('a', 'b'), [WIDGET]: djson('a') };
    let document = newDocument(1, load(files));
    document = addGuide(document, 3, { screen: 1 });
    document = addGuide(document, 4, { fileName: WIDGET, axis: 'y' });

    const again = load({ ...files, [EDITOR_FILE]: written(document) ?? '' });

    expect(again.warnings).toEqual([]);
    expect(again.dashboardPackage.otherFiles).toEqual([]);
    expect(places(again.dashboardPackage, again.guides)).toEqual({
      [DASH]: [[], ['x 3']],
      [WIDGET]: [['y 4']],
    });
  });

  it('keeps the keys it does not know, with and without guides', () => {
    const others = { notes: { 'Dash.djson': ['a\nb', { deep: null }] }, zoom: 2 };
    const document = newDocument(
      1,
      load({ [DASH]: djson('a'), [EDITOR_FILE]: editorFile({}, others) }),
    );
    const guided = written(addGuide(document, 9)) ?? '';
    expect(JSON.parse(guided)).toEqual({
      version: 1,
      guides: { [DASH]: { a: { x: [9], y: [] } } },
      ...others,
    });
    expect(guided).toContain('\n  "notes": {\n    "Dash.djson": [\n');
    expect(JSON.parse(written(document) ?? '')).toEqual({ version: 1, ...others });
  });

  it('is not there without guides, nor after the last one is removed', () => {
    const files = { [DASH]: djson('a'), 'notes.txt': 'mine' };
    const document = newDocument(1, load(files));
    const before = document.history.present.dashboardPackage;
    expect(savedPackage(document)).toBe(before);

    const removed = withoutGuides(addGuide(document, 9));
    expect(savedPackage(removed)).toBe(before);
    expect(hasUnexportedChanges(removed)).toBe(false);
  });

  it.each([
    ['no JSON', '{ "version": 1, "gui', 'is damaged'],
    ['no object', '[]', 'is damaged'],
    ['no version', '{ "guides": {} }', 'is damaged'],
    ['guides of another shape', editorFile({ [DASH]: { a: [5] } }), 'is damaged'],
    ['positions of another type', editorFile({ [DASH]: { a: { x: ['5'] } } }), 'is damaged'],
    ['more on a screen', editorFile({ [DASH]: { a: { x: [5], z: [1] } } }), 'is damaged'],
    ['a later version', '{ "version": 2, "guides": 7 }', 'was saved by a later version'],
  ])('stays as it is when it cannot be read: %s', (_, text, problem) => {
    const document = newDocument(1, load({ [DASH]: djson('a'), [EDITOR_FILE]: text }));
    expect(document.history.present.source.warnings).toHaveLength(1);
    expect(document.history.present.source.warnings[0]).toContain(`"dash-editor.json" ${problem}`);
    expect(document.history.present.source.warnings[0]).toContain('guides are not saved to it');

    const guided = addGuide(document, 9);

    expect(placesIn(guided)).toEqual({ [DASH]: [['x 9']] });
    expect(written(guided)).toBe(text);
    expect(hasUnexportedChanges(guided)).toBe(false);
  });
});

describe('the screens in the editor’s file', () => {
  const guidesIn = (document: OpenDocument): unknown => {
    const json: unknown = JSON.parse(written(document) ?? '{}');
    return typeof json === 'object' && json !== null && 'guides' in json ? json.guides : undefined;
  };

  it('go by their place when the ScreenId is missing or repeated, unlike any id', () => {
    const files = { [DASH]: djson('#1', undefined, 'twice', 'twice') };
    let document = newDocument(1, load(files));
    for (const screen of [0, 1, 2, 3]) document = addGuide(document, screen, { screen });
    const text = written(document) ?? '';

    expect(guidesIn(document)).toEqual({
      [DASH]: {
        '##1': { x: [0], y: [] },
        '#2': { x: [1], y: [] },
        '#3': { x: [2], y: [] },
        '#4': { x: [3], y: [] },
      },
    });
    const again = load({ ...files, [EDITOR_FILE]: text });
    expect(places(again.dashboardPackage, again.guides)).toEqual({
      [DASH]: [['x 0'], ['x 1'], ['x 2'], ['x 3']],
    });
  });

  it('follow a renamed widget, and a duplicate has its own', () => {
    const files = { [DASH]: djson('a'), [WIDGET]: djson('w') };
    let document = addGuide(newDocument(1, load(files)), 7, { fileName: WIDGET });
    document = addGuide(document, 8);
    document = edited(document, (before) => renameWidget(before, WIDGET, 'Clock').dashboardPackage);
    document = edited(document, (before) => duplicateScreen(before, DASH, 0, 'b').dashboardPackage);
    const [original = '', copy = ''] = screenIdentities(
      document.history.present.dashboardPackage,
      DASH,
    );
    document = editGuides(document, 1, copyGuides([[original, copy]])) ?? document;

    expect(guidesIn(document)).toEqual({
      'Clock.djson': { w: { x: [7], y: [] } },
      [DASH]: { a: { x: [8], y: [] }, b: { x: [8], y: [] } },
    });
  });

  it('lose the guides of one that is gone, which no other screen gets', () => {
    const document = addGuide(newDocument(1, load({ [DASH]: djson('a', 'b') })), 8);
    const deleted = edited(document, (before) => deleteScreen(before, DASH, 0).dashboardPackage);
    expect(written(deleted)).toBeUndefined();
    expect(placesIn(undo(deleted))).toEqual({ [DASH]: [['x 8'], []] });

    const gone = editorFile({ [DASH]: { gone: { x: [1] }, '#9': { x: [2] } } });
    const opened = load({ [DASH]: djson('b', 'constructor'), [EDITOR_FILE]: gone });
    expect(places(opened.dashboardPackage, opened.guides)).toEqual({ [DASH]: [[], []] });
  });

  it('keep the guides of a widget file that cannot be read', () => {
    const own = { [WIDGET]: { w: { x: [1], y: [] }, '#2': { x: [], y: [2] } } };
    const files = { [DASH]: djson('a'), [WIDGET]: '<<<<<<<', [EDITOR_FILE]: editorFile(own) };
    expect(guidesIn(addGuide(newDocument(1, load(files)), 3))).toEqual({
      ...own,
      [DASH]: { a: { x: [3], y: [] } },
    });
  });
});

/** Saves the document as the page does, without its pauses. */
class Saving {
  document: OpenDocument;
  status: FileStatus | null = null;
  private saver: FileSaver | null = null;

  constructor(document: OpenDocument) {
    this.document = document;
    this.start();
  }

  private start(): void {
    const { place } = this.document;
    if (place === null) throw new Error('No place');
    this.saver?.stop();
    this.saver = createFileSaver(place, packageForFiles(this.document), {
      onStatus: (status) => {
        this.status = status;
      },
      onSaved: () => {
        const { document } = this;
        this.document = markExported(document, document.id, savedPackage(document)) ?? document;
      },
      onLoaded: (loaded) => {
        this.document = reloadedDocument(this.document.id + 1, this.document, loaded);
        this.start();
      },
      onUnreadable: (error) => {
        throw new Error(error);
      },
      persist: () => this.keepInBrowser(),
    });
  }

  keepInBrowser(): Promise<void> {
    return saveInBrowser(this.document, this.saver?.stored() ?? null);
  }

  async change(document: OpenDocument): Promise<void> {
    this.document = document;
    this.saver?.change(packageForFiles(document), document.history.present.source.originals);
    await this.saver?.save();
  }

  async look(): Promise<void> {
    await this.saver?.save();
  }

  choose(version: 'disk' | 'mine'): void {
    this.saver?.choose(version);
  }

  stop(): void {
    this.saver?.stop();
  }
}

describe('guides in the user’s files', () => {
  const running: Saving[] = [];
  const saving = async (document: OpenDocument) => {
    const made = new Saving(document);
    running.push(made);
    await made.look();
    return made;
  };
  const open = async (handle: FileSystemDirectoryHandle | FileSystemFileHandle) => {
    const loaded = await openPlace(placeOf(handle));
    if (!loaded.ok) throw new Error(loaded.error);
    return saving(newDocument(1, loaded));
  };
  beforeEach(() => {
    browser.record = undefined;
  });
  afterEach(() => {
    for (const each of running.splice(0)) each.stop();
  });

  it.each(['a folder', 'a .simhubdash'])(
    'are there again after another dashboard was open, in %s',
    async (kind) => {
      const disks = ['a', 'b'].map((id) => {
        const files = { [DASH]: djson(id), 'notes.txt': 'mine' };
        return kind === 'a folder'
          ? new Disk(files)
          : new Disk({ [PACKED]: zipped('Dash', files) });
      });
      const handles = disks.map((disk) =>
        kind === 'a folder' ? disk.folder() : disk.file(PACKED),
      );
      const reopen = (index: number) => {
        const handle = handles[index];
        if (handle === undefined) throw new Error('No such dashboard');
        return open(handle);
      };
      const first = await reopen(0);
      await first.change(addGuide(first.document, 10));
      expect(hasUnexportedChanges(first.document)).toBe(false);
      const second = await reopen(1);
      expect(placesIn(second.document)).toEqual({ [DASH]: [[]] });
      await second.change(addGuide(second.document, 20));

      const changes = disks.map((disk) => [...disk.changes]);
      expect(placesIn((await reopen(0)).document)).toEqual({ [DASH]: [['x 10']] });
      expect(placesIn((await reopen(1)).document)).toEqual({ [DASH]: [['x 20']] });
      expect(disks.map((disk) => disk.changes)).toEqual(changes);
    },
  );

  function folderWithFonts(disk: Disk) {
    const folder = disk.folder();
    folder.getDirectoryHandle = (dir) => {
      const nested = disk.folder();
      nested.getFileHandle = (name) => Promise.resolve(disk.file(dir + '/' + name));
      nested.removeEntry = (name) => folder.removeEntry(dir + '/' + name);
      return Promise.resolve(nested);
    };
    return folder;
  }

  it('saves and removes the licence with the last font of its family', async () => {
    const disk = new Disk({ [DASH]: djson('a'), 'notes.txt': 'mine' });
    const opened = await open(folderWithFonts(disk));
    const bytes = new Uint8Array(
      readFileSync(new URL('../model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url)),
    );
    const { document } = opened;
    const added = editDocument(document, document.id, (pkg) =>
      changeFonts(pkg, {
        remove: [],
        add: [{ path: 'TurretRoad.ttf', bytes }],
        licence: { kind: 'OFL', bytes: strToU8('font terms') },
      }),
    );
    if (!added) throw new Error('No document');
    await opened.change(added);
    expect(disk.bytes('_SHFonts/TurretRoad.ttf')).toEqual(bytes);
    expect(disk.text('Turret Road OFL.txt')).toBe('font terms');
    const removed = editDocument(added, added.id, (pkg) =>
      changeFonts(pkg, { remove: pkg.fonts.map((font) => font.path), add: [], licence: null }),
    );
    if (!removed) throw new Error('No document');
    await opened.change(removed);
    expect(disk.bytes('_SHFonts/TurretRoad.ttf')).toBeUndefined();
    expect(disk.text('Turret Road OFL.txt')).toBeUndefined();
    expect(disk.text('notes.txt')).toBe('mine');
  });

  it('change only the editor’s file, and need no new pictures', async () => {
    const disk = new Disk({ [DASH]: djson('a'), [`${DASH}.png`]: 'picture' });
    const open1 = await open(disk.folder());
    await open1.change(addGuide(open1.document, 10));
    expect(disk.changes).toEqual(['write dash-editor.json']);
    expect(filePicturesAreOld(open1.document)).toBe(false);

    await open1.change(withoutGuides(open1.document));
    expect(disk.changes).toEqual(['write dash-editor.json', 'remove dash-editor.json']);
    expect(disk.names()).toEqual([DASH, `${DASH}.png`]);
  });

  it('are no change when opened, and undoing gives the file back as it was', async () => {
    const disk = new Disk({ [DASH]: djson('a'), [EDITOR_FILE]: AT_5 });
    const opened = await open(disk.folder());
    expect(opened.document.history.past).toEqual([]);
    expect(hasUnexportedChanges(opened.document)).toBe(false);
    expect(disk.changes).toEqual([]);

    await opened.change(addGuide(opened.document, 6));
    expect(disk.text(EDITOR_FILE)).toContain('[5, 6]');
    await opened.change(undo(opened.document));
    expect(disk.text(EDITOR_FILE)).toBe(AT_5);
  });

  it('a dashboard without them is left as it was, byte for byte', async () => {
    const files = { [DASH]: djson('a'), [WIDGET]: djson('a'), 'notes.txt': 'mine' };
    const bytes = zipped('Dash', files);
    const disk = new Disk({ [PACKED]: bytes });
    const opened = await open(disk.file(PACKED));
    await opened.look();
    expect(disk.changes).toEqual([]);
    expect(disk.bytes(PACKED)).toBe(bytes);

    const loaded = loadSimhubdash(bytes);
    if (!loaded.ok) throw new Error(loaded.error);
    expect(unzipped(writeSimhubdash(savedPackage(newDocument(1, loaded))))).toEqual({
      ...files,
      [DASH]: JSON.stringify(JSON.parse(files[DASH])),
      [WIDGET]: JSON.stringify(JSON.parse(files[WIDGET])),
    });
  });

  describe.each(['folder', 'archive'])('%s reloads', (kind) => {
    const picture = DASH + '.ressources';
    const font = '_SHFonts/Test.ttf';
    const original = {
      [DASH]: strToU8(djson('a')),
      [EDITOR_FILE]: strToU8(editorFile({ [DASH]: { a: { x: [5] } } }, { extra: 'first' })),
      [picture]: zipSync({ 'logo.png': new Uint8Array([0, 255, 7]) }),
      [DASH + '.png']: new Uint8Array([3, 4]),
      [font]: new Uint8Array([0, 128, 9]),
    };
    const pack = (files: Record<string, Uint8Array>) =>
      kind === 'folder'
        ? files
        : {
            [PACKED]: zipSync(
              Object.fromEntries(
                Object.entries(files).map(([path, bytes]) => ['Dash/' + path, bytes]),
              ),
              { level: 0 },
            ),
          };
    const start = async () => {
      const before = pack(original);
      const disk = new Disk(before);
      const opened = await open(kind === 'folder' ? folderWithFonts(disk) : disk.file(PACKED));
      const replace = (files: Record<string, Uint8Array>) => {
        for (const name of disk.names()) disk.delete(name);
        for (const [name, bytes] of Object.entries(files)) disk.put(name, bytes);
      };
      const contents = () =>
        Object.fromEntries(disk.names().map((name) => [name, disk.bytes(name)]));
      return { before, opened, replace, contents };
    };

    it('saves the exact files across consecutive loads, undo and redo', async () => {
      const { before, opened, replace, contents } = await start();
      const middle = pack({ [DASH]: strToU8(djson('a')), [EDITOR_FILE]: strToU8(AT_5) });
      const last = pack({ [DASH]: strToU8(djson('a') + '  '), [EDITOR_FILE]: strToU8(AT_5) });
      for (const files of [middle, last]) {
        replace(files);
        await opened.look();
        expect(hasUnexportedChanges(opened.document)).toBe(false);
      }
      await opened.change(undo(opened.document));
      expect(contents()).toEqual(middle);
      const back = undo(opened.document);
      expect(filePicturesAreOld(back)).toBe(false);
      await opened.change(back);
      expect(contents()).toEqual(before);
      expect(hasUnexportedChanges(opened.document)).toBe(false);
      for (const files of [middle, last]) {
        const { document } = opened;
        await opened.change(changeDocument(document, document.id, redone) ?? document);
        expect(contents()).toEqual(files);
      }
    });

    it('undoes a conflict load to the unsaved version and then the earlier edit', async () => {
      const { before, opened, replace, contents } = await start();
      const mine = addGuide(opened.document, 6);
      const outside = pack({ [DASH]: strToU8(djson('b')) });
      replace(outside);
      await opened.change(mine);
      expect(opened.status?.kind).toBe('changed-outside');
      opened.choose('disk');
      await vi.waitFor(() => {
        expect(opened.status?.kind).toBe('saved');
      });
      expect(contents()).toEqual(outside);
      const back = undo(opened.document);
      expect(back.history.present).toBe(mine.history.present);
      expect(hasUnexportedChanges(back)).toBe(true);
      await opened.change(back);
      if (opened.document.place === null) throw new Error('No place');
      const again = await openPlace(opened.document.place.place);
      if (!again.ok) throw new Error(again.error);
      expect(places(again.dashboardPackage, again.guides)).toEqual({ [DASH]: [['x 5', 'x 6']] });
      expect(again.keptData?.others).toEqual({ extra: 'first' });
      expect(written(addGuide(opened.document, 7))).toContain('first');
      await opened.change(undo(opened.document));
      expect(contents()).toEqual(before);
    });
  });

  it('restores the archive last saved by the editor without zipping it again', async () => {
    const disk = new Disk({ [PACKED]: zipped('Dash', { [DASH]: djson('a') }) });
    const opened = await open(disk.file(PACKED));
    try {
      vi.setSystemTime(new Date(2026, 0, 1));
      await opened.change(addGuide(opened.document, 6));
      const saved = disk.bytes(PACKED);
      disk.put(PACKED, zipped('Dash', { [DASH]: djson('b') }));
      await opened.look();
      vi.setSystemTime(new Date(2026, 0, 2));
      await opened.change(undo(opened.document));
      expect(disk.bytes(PACKED)).toEqual(saved);
      await opened.change(undo(opened.document));
      expect(disk.bytes(PACKED)).not.toEqual(saved);
      const { document } = opened;
      await opened.change(changeDocument(document, document.id, redone) ?? document);
      expect(disk.bytes(PACKED)).toEqual(saved);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps earlier saved edits and their previews, leaving unrelated files alone', async () => {
    const disk = new Disk({ [DASH]: djson('a', 'b'), 'old.txt': 'old' });
    const opened = await open(disk.folder());
    const mine = edited(
      opened.document,
      (before) => deleteScreen(before, DASH, 1).dashboardPackage,
    );
    const preview = { path: DASH + '.png', bytes: new Uint8Array([5, 6]) };
    await opened.change(
      withDrawnPictures(mine, mine.id, mine.history.present.dashboardPackage, [preview]) ?? mine,
    );
    const saved = disk.bytes(DASH);
    disk.put(DASH, djson('outside'));
    disk.delete(preview.path);
    disk.delete('old.txt');
    disk.put('new.txt', 'new');
    await opened.look();
    await opened.change(undo(opened.document));
    expect(disk.bytes(DASH)).toEqual(saved);
    expect(disk.bytes(preview.path)).toEqual(preview.bytes);
    expect(filePicturesAreOld(opened.document)).toBe(false);
    await opened.change(undo(opened.document));
    expect(disk.text(DASH)).toBe(djson('a', 'b'));
    expect(disk.names()).toEqual([DASH, 'new.txt']);
  });

  it('are loaded when only the file changed outside', async () => {
    const disk = new Disk({ [DASH]: djson('a'), [EDITOR_FILE]: AT_5 });
    const opened = await open(disk.folder());
    disk.put(EDITOR_FILE, AT_5.replace('5', '77'));
    await opened.look();
    expect(placesIn(opened.document)).toEqual({ [DASH]: [['x 77']] });

    disk.delete(EDITOR_FILE);
    await opened.look();
    expect(placesIn(opened.document)).toEqual({ [DASH]: [[]] });
    expect(disk.changes).toEqual([]);
  });

  it.each(['disk', 'mine'] as const)(
    'ask when they and the file outside changed, then keep the version: %s',
    async (answer) => {
      const disk = new Disk({ [DASH]: djson('a'), [EDITOR_FILE]: AT_5 });
      const opened = await open(disk.folder());
      const outside = AT_5.replace('5', '77');
      disk.put(EDITOR_FILE, outside);
      await opened.change(addGuide(opened.document, 6));
      expect(opened.status?.kind).toBe('changed-outside');
      expect(disk.text(EDITOR_FILE)).toBe(outside);

      opened.choose(answer);
      await vi.waitFor(() => {
        expect(opened.status?.kind).toBe('saved');
        expect(placesIn(opened.document)).toEqual({
          [DASH]: [answer === 'disk' ? ['x 77'] : ['x 5', 'x 6']],
        });
      });
      if (answer === 'disk') expect(disk.text(EDITOR_FILE)).toBe(outside);
      else expect(disk.text(EDITOR_FILE)).toContain('[5, 6]');
    },
  );

  it('leave a file that cannot be read, and stay while the page or the dashboard is reloaded', async () => {
    const disk = new Disk({ [DASH]: djson('a'), [EDITOR_FILE]: '{ half' });
    const opened = await open(disk.folder());
    await opened.change(addGuide(opened.document, 6));
    expect(disk.changes).toEqual([]);

    disk.put(DASH, djson('a', 'b'));
    await opened.look();
    expect(placesIn(opened.document)).toEqual({ [DASH]: [['x 6'], []] });
    await opened.keepInBrowser();
    const { document } = await restore();
    if (document === null) throw new Error('Not restored');
    expect(placesIn(document)).toEqual({ [DASH]: [['x 6'], []] });
    await saving(document);
    expect(disk.text(EDITOR_FILE)).toBe('{ half');
    expect(disk.changes).toEqual([]);
  });

  /** The record as the editor wrote it before it had a file of its own. */
  const oldRecord = (document: OpenDocument): StoredDashboard => {
    const { present } = document.history;
    const { record } = browser;
    if (record === undefined) throw new Error('Nothing saved');
    return {
      ...record,
      files: record.files.filter(({ path }) => path !== EDITOR_FILE),
      guides: toStoredGuides(present.dashboardPackage, present.guides),
    };
  };

  it.each(['a folder', 'a .simhubdash'])(
    'of an old record are saved to %s without a change',
    async (kind) => {
      const files = { [DASH]: djson('a') };
      const disk = new Disk(kind === 'a folder' ? files : { [PACKED]: zipped('Dash', files) });
      const opened = await open(kind === 'a folder' ? disk.folder() : disk.file(PACKED));
      await opened.keepInBrowser();
      opened.stop();
      browser.record = oldRecord(addGuide(opened.document, 6));

      const { document } = await restore();
      if (document === null) throw new Error('Not restored');
      expect(placesIn(document)).toEqual({ [DASH]: [['x 6']] });
      expect(hasUnexportedChanges(document)).toBe(true);
      const again = await saving(document);

      const saved =
        kind === 'a folder'
          ? disk.text(EDITOR_FILE)
          : unzipped(disk.bytes(PACKED) ?? new Uint8Array())[EDITOR_FILE];
      expect(saved).toContain('"a": { "x": [6], "y": [] }');
      expect(hasUnexportedChanges(again.document)).toBe(false);
    },
  );

  it('are to be exported when the browser alone keeps the dashboard', async () => {
    const document = newDocument(1, load({ [DASH]: djson('a') }));
    const guided = addGuide(document, 6);
    expect(hasUnexportedChanges(guided)).toBe(true);
    await saveInBrowser(guided, null);
    expect(browser.record?.guides).toEqual([]);
    const { document: restored } = await restore();
    if (restored === null) throw new Error('Not restored');
    expect(placesIn(restored)).toEqual({ [DASH]: [['x 6']] });
    expect(hasUnexportedChanges(restored)).toBe(true);

    await saveInBrowser(document, null);
    browser.record = oldRecord(guided);
    const { document: old } = await restore();
    expect(old !== null && hasUnexportedChanges(old)).toBe(true);
  });
});

it('reads back what it writes as the same package and guides', () => {
  const { dashboardPackage } = load({ [DASH]: djson('a'), 'notes.txt': 'mine' });
  const [screen = ''] = screenIdentities(dashboardPackage, DASH);
  const guides = withGuide(NO_GUIDES, screen, newGuide('y', 3));
  const keptData = { guides: [], others: { more: 1 } };
  const taken = takeEditorFile(withEditorFile(dashboardPackage, guides, keptData), ['first']);
  expect(taken).toMatchObject({ dashboardPackage, keptData, warnings: ['first'] });
});
