import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expectNoConsoleErrors } from './canvas';
import { fileAction, fileName, saved, screenRow, treeItem } from './editor';
import {
  changesOnDisk,
  comeBack,
  emptyFolder,
  fileState,
  filesIn,
  fileText,
  openPicked,
  pickNext,
  putFiles,
  removeFile,
  repositoryFiles,
  setPermission,
  useUserFiles,
  type Files,
} from './user-files';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
// Written by hand with line breaks, which the editor would not write.
const editing = repositoryFiles(fixture('Editing'));
const properties = repositoryFiles(fixture('Properties'));
const widgets = repositoryFiles(fixture('Widgets'));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const question = (page: Page) => page.getByRole('dialog', { name: 'Changed outside the editor' });
const replaceQuestion = (page: Page) =>
  page.getByRole('dialog', { name: 'Open another dashboard?' });
const newDialog = (page: Page) => page.getByRole('dialog', { name: 'New dashboard' });
const speed = (page: Page, name = 'speed') => treeItem(page, 'TextItem', name);
const undo = (page: Page) => page.keyboard.press('Control+z');

async function rename(page: Page, to: string, from = 'speed') {
  await speed(page, from).dblclick();
  await page.keyboard.type(to);
  await page.keyboard.press('Enter');
  await expect(speed(page, to)).toBeVisible();
}

const packed = (folder: string, files: Files) =>
  strFromU8(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([path, text]) => [
          `${folder}\\${path.replaceAll('/', '\\')}`,
          strToU8(text, true),
        ]),
      ),
    ),
    true,
  );
const unpacked = (text: string): Files =>
  Object.fromEntries(
    Object.entries(unzipSync(strToU8(text, true))).map(([path, bytes]) => [
      path,
      strFromU8(bytes, true),
    ]),
  );
/** The picked `.simhubdash` files lie beside each other. */
const simhubdash = async (page: Page) => unpacked(await fileText(page, '', 'Dash.simhubdash'));

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await useUserFiles(page);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Open a dashboard' })).toBeVisible();
});

test('a folder: only the changed file is written, and undo gives its first content back', async ({
  page,
}) => {
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  await expect(title(page)).toHaveAttribute('title', 'Editing\nEditing');

  await rename(page, 'velocity');
  await fileState(page, 'saved');
  const files = await filesIn(page, 'Editing');
  expect(files['Editing.djson']).toContain('"Name":"velocity"');
  expect({ ...files, 'Editing.djson': '' }).toEqual({ ...editing, 'Editing.djson': '' });
  expect(await changesOnDisk(page)).toEqual(['write Editing.djson']);

  await undo(page);
  await expect(speed(page)).toBeVisible();
  await fileState(page, 'saved');
  expect(await filesIn(page, 'Editing')).toEqual(editing);
  expect(await changesOnDisk(page)).toEqual(['write Editing.djson']);
});

test('a .simhubdash: saved, and saved to again after a reload', async ({ page }) => {
  test.slow();
  // Dash Studio's older copies are no part of the dashboard, and must not be lost.
  const inside: Files = { ...editing, '_Backups/Editing_b1.djson': 'an older one' };
  await putFiles(page, '', { 'Dash.simhubdash': packed('Editing', inside) });
  await openPicked(page, 'file', 'Dash.simhubdash');
  await rename(page, 'velocity');
  await fileState(page, 'saved');
  const files = await simhubdash(page);
  expect(Object.keys(files).sort()).toEqual(
    Object.keys(inside)
      .map((path) => `Editing\\${path.replaceAll('/', '\\')}`)
      .sort(),
  );
  expect(files['Editing\\Editing.djson']).toContain('"Name":"velocity"');

  await page.reload();
  await expect(speed(page, 'velocity')).toBeVisible();
  await fileState(page, 'saved');
  await rename(page, 'pace', 'velocity');
  await fileState(page, 'saved');
  const again = await simhubdash(page);
  expect(again['Editing\\Editing.djson']).toContain('"Name":"pace"');
  expect(again['Editing\\_Backups\\Editing_b1.djson']).toBe('an older one');
});

test('opening and changing nothing writes nothing, also after a reload', async ({ page }) => {
  test.slow();
  await putFiles(page, 'Editing', editing);
  const original = packed('Editing', editing);
  await putFiles(page, '', { 'Dash.simhubdash': original });
  for (const [kind, name] of [
    ['folder', 'Editing'],
    ['file', 'Dash.simhubdash'],
  ] as const) {
    await openPicked(page, kind, name);
    await fileState(page, 'saved');
    await screenRow(page, 'Garage').click();
    await saved(page);
    expect(await changesOnDisk(page)).toEqual([]);
    await page.reload();
    await fileState(page, 'saved');
    expect(await changesOnDisk(page)).toEqual([]);
    await page.evaluate(`new Promise((done) => {
      indexedDB.open('simhub-dash-editor').onsuccess = ({ target }) => {
        const transaction = target.result.transaction('dashboard', 'readwrite');
        transaction.objectStore('dashboard').clear();
        transaction.oncomplete = () => done();
      };
    })`);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Open a dashboard' })).toBeVisible();
  }
  expect(await filesIn(page, 'Editing')).toEqual(editing);
  expect(await fileText(page, '', 'Dash.simhubdash')).toBe(original);
});

test('a new dashboard is made in an empty folder, which names it', async ({ page }) => {
  await putFiles(page, 'Full', { 'notes.txt': 'mine' });
  await emptyFolder(page, 'CON');
  await putFiles(page, 'Fresh', { '.DS_Store': 'system' });
  const start = page.getByRole('region', { name: 'Open a dashboard' });
  const create = start.getByRole('button', { name: 'New dashboard…' });

  await create.click();
  await expect(newDialog(page)).toHaveCount(0);
  await pickNext(page, 'Full');
  await create.click();
  await expect(page.getByRole('alert')).toContainText('The folder “Full” is not empty.');
  await pickNext(page, 'CON');
  await create.click();
  await expect(page.getByRole('alert')).toContainText('Windows keeps the name "CON" for itself.');
  await expect(newDialog(page)).toHaveCount(0);

  await pickNext(page, 'Fresh');
  await create.click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(newDialog(page)).toContainText('“Fresh”');
  await expect(newDialog(page).getByRole('textbox', { name: 'Name' })).toHaveCount(0);
  await expect(newDialog(page).getByRole('textbox', { name: 'Width' })).toBeFocused();
  await page.keyboard.type('800');
  await newDialog(page).getByRole('textbox', { name: 'Height' }).fill('480');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Fresh');
  await fileState(page, 'saved');

  const files = await filesIn(page, 'Fresh');
  expect(Object.keys(files).sort()).toEqual(['.DS_Store', 'Fresh.djson', 'Fresh.djson.metadata']);
  expect(JSON.parse(files['Fresh.djson'] ?? '')).toMatchObject({ BaseWidth: 800, BaseHeight: 480 });
  expect(await filesIn(page, 'Full')).toEqual({ 'notes.txt': 'mine' });
});

test('permission refused: the change waits in the browser until it is allowed', async ({
  page,
}) => {
  test.slow();
  await putFiles(page, '', { 'Dash.simhubdash': packed('Editing', editing) });
  await setPermission(page, 'prompt', 'denied');
  await openPicked(page, 'file', 'Dash.simhubdash');
  const refused = page.getByRole('alert').filter({
    hasText: 'Changes are not saved to Dash.simhubdash',
  });
  await expect(refused).toBeVisible();
  await rename(page, 'velocity');
  await saved(page);
  await page.reload();

  await expect(speed(page, 'velocity')).toBeVisible();
  await expect(refused).toBeVisible();
  expect((await simhubdash(page))['Editing\\Editing.djson']).toBe(editing['Editing.djson']);
  await setPermission(page, 'prompt', 'granted');
  await page.getByRole('button', { name: 'Allow saving' }).click();
  await fileState(page, 'saved');
  await expect(refused).toHaveCount(0);
  expect((await simhubdash(page))['Editing\\Editing.djson']).toContain('"Name":"velocity"');
});

test('permission lost, after a reload and while the page is open', async ({ page }) => {
  test.slow();
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  await setPermission(page, 'prompt');
  await rename(page, 'velocity');
  const refused = page.getByRole('alert').filter({ hasText: 'Changes are not saved to Editing' });
  await expect(refused).toBeVisible();
  await saved(page);

  await page.reload();
  await expect(speed(page, 'velocity')).toBeVisible();
  await expect(refused).toBeVisible();
  await rename(page, 'pace', 'velocity');
  await saved(page);
  expect(await filesIn(page, 'Editing')).toEqual(editing);

  // The changes are in no file, so replacing them asks.
  await putFiles(page, 'Properties', properties);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await pickNext(page, 'Properties');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();
  await expect(replaceQuestion(page)).toContainText('are not saved to “Editing”');
  await replaceQuestion(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(replaceQuestion(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Allow saving' }).click();
  await fileState(page, 'saved');
  expect(await fileText(page, 'Editing', 'Editing.djson')).toContain('"Name":"pace"');
});

test('a file changed outside is loaded when nothing is unsaved', async ({ page }) => {
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  const outside = (editing['Editing.djson'] ?? '').replace('"speed"', '"outside"');
  await putFiles(page, 'Editing', { 'Editing.djson': outside });

  await comeBack(page);

  await expect(speed(page, 'outside')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('“Editing” was changed outside the editor.');
  await fileState(page, 'saved');
  await expect(question(page)).toHaveCount(0);
  expect(await changesOnDisk(page)).toEqual([]);

  // The notice goes with the next change.
  await rename(page, 'next', 'outside');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await fileState(page, 'saved');

  // One that cannot be read leaves the open dashboard, and is not overwritten.
  await putFiles(page, 'Editing', { 'Editing.djson': '{ half' });
  await comeBack(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Not saved to Editing' })).toContainText(
    'the version on disk cannot be opened',
  );
  await expect(speed(page, 'next')).toBeVisible();
  expect(await fileText(page, 'Editing', 'Editing.djson')).toBe('{ half');
});

for (const answer of ['Load the version on disk', 'Keep mine and overwrite']) {
  test(`both changed: ${answer}`, async ({ page }) => {
    await putFiles(page, 'Editing', editing);
    await openPicked(page, 'folder', 'Editing');
    await fileState(page, 'saved');
    const outside = (editing['Editing.djson'] ?? '').replace('"speed"', '"outside"');
    // Another program's own file, too.
    await putFiles(page, 'Editing', { 'Editing.djson': outside, 'More.djson': '{"Screens":[]}' });

    // The page never lost the focus: the save itself finds it.
    await rename(page, 'mine');

    await expect(question(page)).toBeVisible();
    // Keys meant for the editor answer nothing.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await undo(page);
    await expect(question(page)).toBeVisible();
    expect(await fileText(page, 'Editing', 'Editing.djson')).toBe(outside);
    await question(page).getByRole('button', { name: answer }).click();
    await expect(question(page)).toHaveCount(0);
    const mine = answer.startsWith('Keep');
    await expect(speed(page, mine ? 'mine' : 'outside')).toBeVisible();
    await fileState(page, 'saved');
    const files = await filesIn(page, 'Editing');
    if (mine) expect(files['Editing.djson']).toContain('"Name":"mine"');
    else expect(files['Editing.djson']).toBe(outside);
    expect(files['More.djson']).toBe('{"Screens":[]}');
    expect((await changesOnDisk(page)).join()).not.toContain('remove');
  });
}

test('notes beside the dashboard can change without the editor minding', async ({ page }) => {
  await putFiles(page, 'Editing', { ...editing, 'notes.txt': 'old', 'gone.txt': 'old' });
  await openPicked(page, 'folder', 'Editing');
  await rename(page, 'mine');
  await fileState(page, 'saved');
  await putFiles(page, 'Editing', { 'notes.txt': 'new', 'README.md': 'added' });
  await removeFile(page, 'Editing', 'gone.txt');
  await changesOnDisk(page);

  await comeBack(page);
  await rename(page, 'again', 'mine');

  // Saved without a question, and with the undo history still there.
  await expect.poll(() => changesOnDisk(page)).toEqual(['write Editing.djson']);
  await fileState(page, 'saved');
  await undo(page);
  await undo(page);
  await expect(speed(page)).toBeVisible();
  await expect
    .poll(() => filesIn(page, 'Editing'))
    .toEqual({ ...editing, 'notes.txt': 'new', 'README.md': 'added' });
});

test('renaming and deleting a widget does so to its files, and to no other', async ({ page }) => {
  test.slow();
  const others: Files = {
    '_Backups/Widgets_b1.djson': 'an older one',
    '.hidden': 'mine',
    '.git/config': 'repository',
  };
  await putFiles(page, 'Widgets', {
    ...widgets,
    'Spare.djson.carclasses': '[]',
    ...others,
  });
  await openPicked(page, 'folder', 'Widgets');
  await fileState(page, 'saved');
  // Written by others, and no change of the dashboard.
  others['_Backups/Widgets_b2.djson'] = 'another';
  others['.hidden'] = 'changed';
  await putFiles(page, 'Widgets', others);

  await fileAction(page, 'Spare', 'Rename');
  const field = page.getByRole('textbox', { name: 'Name of Spare' });
  await expect(field).toBeFocused();
  // The case alone. On Windows and on a Mac it is the same file, so the old one has to go first.
  await field.fill('SPARE');
  await field.press('Enter');
  await expect(fileName(page, 'SPARE')).toBeVisible();
  await fileState(page, 'saved');
  const changes = await changesOnDisk(page);
  expect(changes).toHaveLength(4);
  for (const name of ['djson', 'djson.carclasses']) {
    const removed = changes.indexOf(`remove Spare.${name}`);
    expect(changes.indexOf(`write SPARE.${name}`)).toBe(removed + 1);
    expect(removed).toBeGreaterThanOrEqual(0);
  }
  const renamed = Object.fromEntries(
    Object.entries({ ...widgets, 'Spare.djson.carclasses': '[]' }).map(([path, text]) => [
      path.replace('Spare', 'SPARE'),
      text,
    ]),
  );
  expect(Object.keys(await filesIn(page, 'Widgets')).sort()).toEqual(
    Object.keys({ ...renamed, ...others }).sort(),
  );

  await fileAction(page, 'SPARE', 'Delete');
  await expect(fileName(page, 'SPARE')).toHaveCount(0);
  await fileState(page, 'saved');
  const files = await filesIn(page, 'Widgets');
  expect(Object.keys(files).filter((path) => /spare/i.test(path))).toEqual([]);
  expect(files).toMatchObject(others);

  await undo(page);
  await expect(fileName(page, 'SPARE')).toBeVisible();
  await undo(page);
  await expect(fileName(page, 'Spare')).toBeVisible();
  await fileState(page, 'saved');
  expect(await filesIn(page, 'Widgets')).toEqual({
    ...widgets,
    'Spare.djson.carclasses': '[]',
    ...others,
  });
});

test('a save that fails says why, and the next one that works removes it', async ({ page }) => {
  test.slow();
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  const failure = page.getByRole('alert').filter({ hasText: 'Not saved to Editing' });
  for (const [error, reason] of [
    ['QuotaExceededError', 'the disk is full'],
    ['NoModificationAllowedError', 'another program is using it'],
  ]) {
    await page.evaluate(`window.failWith = ${JSON.stringify(error)}`);
    await rename(page, 'velocity');
    await expect(failure).toContainText(reason ?? '');
    await undo(page);
    await expect(speed(page)).toBeVisible();
  }
  const failures = () => page.evaluate<number>('window.failures');
  const before = await failures();
  await rename(page, 'pace');
  // More than the change and its new pictures ask for: it is tried again by itself.
  await expect.poll(failures, { timeout: 45_000 }).toBeGreaterThan(before + 2);
  await page.evaluate('window.failWith = null');

  await expect(failure).toHaveCount(0, { timeout: 25_000 });
  await fileState(page, 'saved');
  expect(await fileText(page, 'Editing', 'Editing.djson')).toContain('"Name":"pace"');

  await removeFile(page, '', 'Editing');
  await comeBack(page);
  await expect(failure).toContainText('it was moved or deleted');
  await expect(speed(page, 'pace')).toBeVisible();
});

test('a change made during a save is saved after it, one save at a time', async ({ page }) => {
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  await page.evaluate(`
    window.waiting = 0;
    window.beforeWrite = () => {
      window.waiting++;
      return new Promise((go) => { window.go = go; });
    };
  `);
  const waiting = () => page.evaluate<number>('window.waiting');
  await rename(page, 'first');
  await expect.poll(waiting).toBe(1);
  await rename(page, 'second', 'first');
  await saved(page);
  await comeBack(page);
  // Longer than the pause before a save.
  await page.waitForTimeout(1500);
  expect(await waiting()).toBe(1);

  await page.evaluate('window.beforeWrite = null; window.go()');
  await fileState(page, 'saved');
  expect(await fileText(page, 'Editing', 'Editing.djson')).toContain('"Name":"second"');
  expect(await changesOnDisk(page)).toEqual(['write Editing.djson', 'write Editing.djson']);
});

test('a save cut off by a reload is finished without a question', async ({ page }) => {
  test.slow();
  await putFiles(page, 'Widgets', { ...widgets, 'Spare.djson.carclasses': '[]' });
  await openPicked(page, 'folder', 'Widgets');
  await fileState(page, 'saved');
  // The first file is written, the second never.
  await page.evaluate(`
    window.beforeWrite = () => window.changes.length === 0
      ? undefined
      : new Promise(() => { window.stuck = true; });
  `);
  await fileAction(page, 'Spare', 'Rename');
  const field = page.getByRole('textbox', { name: 'Name of Spare' });
  await expect(field).toBeFocused();
  await field.fill('Extra');
  await field.press('Enter');
  await expect.poll(() => page.evaluate('window.stuck')).toBe(true);
  await page.reload();

  await fileState(page, 'saved');
  await expect(question(page)).toHaveCount(0);
  await expect(fileName(page, 'Extra')).toBeVisible();
  const names = Object.keys(await filesIn(page, 'Widgets'));
  expect(names.filter((name) => /Spare|Extra/.test(name)).sort()).toEqual([
    'Extra.djson',
    'Extra.djson.carclasses',
  ]);
});

test('another dashboard replaces a saved one without a question', async ({ page }) => {
  await putFiles(page, 'Editing', editing);
  await putFiles(page, 'Properties', properties);
  await openPicked(page, 'folder', 'Editing');
  await rename(page, 'velocity');
  // At once, before the pause is over.
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await pickNext(page, 'Properties');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();

  await expect(title(page)).toHaveText('Properties');
  await expect(replaceQuestion(page)).toHaveCount(0);
  const files = await filesIn(page, 'Editing');
  expect(files['Editing.djson']).toContain('"Name":"velocity"');
  // They show the change too, as nothing would redraw them later.
  expect(Object.keys(files)).toContain('Editing.djson.png');
});

test('the pictures are redrawn some time after the last change, also after a reload', async ({
  page,
}) => {
  test.slow();
  await putFiles(page, 'Editing', { ...editing, 'Editing.djson.png': 'old' });
  await openPicked(page, 'folder', 'Editing');
  await rename(page, 'velocity');
  await fileState(page, 'saved');
  expect(await changesOnDisk(page)).toEqual(['write Editing.djson']);
  await page.reload();
  await expect(speed(page, 'velocity')).toBeVisible();

  const picture = () => fileText(page, 'Editing', 'Editing.djson.png');
  // A file that is being replaced cannot be read for a moment.
  await expect.poll(() => picture().catch(() => ''), { timeout: 40_000 }).toMatch(/PNG/);
  await fileState(page, 'saved');
  expect(await changesOnDisk(page)).not.toContain('write Editing.djson');

  // The next change leaves them until they are redrawn.
  const drawn = await picture();
  await rename(page, 'pace', 'velocity');
  await fileState(page, 'saved');
  expect(await changesOnDisk(page)).toEqual(['write Editing.djson']);
  expect(await picture()).toBe(drawn);
});

test('an update of the editor that writes files otherwise does not rewrite them', async ({
  page,
}) => {
  test.slow();
  await putFiles(page, 'Editing', editing);
  await openPicked(page, 'folder', 'Editing');
  await fileState(page, 'saved');
  await saved(page);
  // The browser's copy as an earlier version of the editor would have written it.
  await page.evaluate(`(async () => {
    const database = await new Promise((done) => {
      indexedDB.open('simhub-dash-editor').onsuccess = ({ target }) => done(target.result);
    });
    const objects = (mode) => database.transaction('dashboard', mode).objectStore('dashboard');
    const record = await new Promise((done) => {
      objects('readonly').get('open').onsuccess = ({ target }) => done(target.result);
    });
    const file = record.files.find(({ path }) => path === 'Editing.djson');
    file.bytes = new TextEncoder().encode(new TextDecoder().decode(file.bytes) + '\\n');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', file.bytes));
    record.place.known.find(({ path }) => path === 'Editing.djson').content =
      Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    await new Promise((done) => {
      objects('readwrite').put(record, 'open').transaction.oncomplete = done;
    });
  })()`);

  await page.reload();

  await fileState(page, 'saved');
  expect(await changesOnDisk(page)).toEqual([]);
  expect(await filesIn(page, 'Editing')).toEqual(editing);
});
