import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTestValues, saved, treeItem } from './editor';
import { expectNoConsoleErrors } from './canvas';
import { withoutUserFiles } from './user-files';

const editing = fileURLToPath(new URL('./fixtures/Editing', import.meta.url));
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Open another dashboard?' });
const startPage = (page: Page) => page.getByRole('region', { name: 'Open a dashboard' });
const speed = (page: Page) =>
  page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
const openFolder = (page: Page, path: string) =>
  page.getByLabel('Open a dashboard folder').setInputFiles(path);
const speedItem = (page: Page) => treeItem(page, 'TextItem', 'speed');

async function rename(page: Page, to: string, from = 'speed') {
  await treeItem(page, 'TextItem', from).dblclick();
  await page.keyboard.type(to);
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'TextItem', to)).toBeVisible();
}

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await withoutUserFiles(page);
  await page.goto('/');
});

test('a change is kept when the page is reloaded at once', async ({ page }) => {
  test.slow();
  await openFolder(page, editing);
  await saved(page);
  // Several times, as a write that is not committed before the page goes is lost only often.
  let name = 'speed';
  for (let round = 1; round <= 8; round++) {
    const next = `speed${String(round)}`;
    await rename(page, next, name);
    name = next;
    await page.reload();
    await expect(treeItem(page, 'TextItem', name)).toBeVisible();
  }
});

test('saving waits for a pause, except when the page is hidden or left', async ({ page }) => {
  await openFolder(page, editing);
  await saved(page);
  await page.evaluate(`
    window.puts = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) { window.puts++; return put.apply(this, args); };
  `);
  await openTestValues(page);
  await speed(page).fill('');
  await speed(page).pressSequentially('12345');
  await saved(page);
  // Not one for each of the five keys; a slow machine may pause between two of them.
  expect(await page.evaluate<number>('window.puts')).toBeLessThan(3);

  // All in the page, well within the pause.
  const reset = `
    document.querySelector('[aria-label="Reset DataCorePlugin.GameData.SpeedKmh"]').click();
  `;
  const written = await page.evaluate<number[]>(`(async () => {
    const tick = () => new Promise((done) => setTimeout(done, 0));
    window.puts = 0;
    ${reset}
    await tick();
    const waiting = window.puts;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await tick();
    return [waiting, window.puts];
  })()`);
  expect(written).toEqual([0, 1]);

  await page.evaluate('delete document.visibilityState');
  await speed(page).fill('42');
  await saved(page);
  const left = await page.evaluate<number[]>(`(async () => {
    const tick = () => new Promise((done) => setTimeout(done, 0));
    window.puts = 0;
    ${reset}
    await tick();
    const waiting = window.puts;
    window.dispatchEvent(new Event('beforeunload'));
    await tick();
    return [waiting, window.puts];
  })()`);
  expect(left).toEqual([0, 1]);
});

test('a broken file asks nothing and leaves the saved dashboard in place', async ({ page }) => {
  await openFolder(page, editing);
  await rename(page, 'velocity');

  await page.getByRole('banner').drop({
    files: {
      name: 'broken.simhubdash',
      mimeType: 'application/zip',
      buffer: Buffer.from('not a zip'),
    },
  });

  await expect(page.getByRole('alert')).toContainText('not a valid .simhubdash package');
  await expect(dialog(page)).toHaveCount(0);
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
});

test('a saved dashboard that cannot be read shows the start page and stays saved', async ({
  page,
}) => {
  const read = `new Promise((done) => {
    indexedDB.open('simhub-dash-editor').onsuccess = (event) => {
      const get = event.target.result.transaction('dashboard').objectStore('dashboard').get('open');
      get.onsuccess = () => done(get.result);
    };
  })`;
  await openFolder(page, editing);
  await saved(page);
  await page.evaluate(`new Promise((done) => {
    indexedDB.open('simhub-dash-editor').onsuccess = (event) => {
      const transaction = event.target.result.transaction('dashboard', 'readwrite');
      transaction.objectStore('dashboard').put({ version: 99 }, 'open');
      transaction.oncomplete = () => done();
    };
  })`);

  await page.reload();

  await expect(startPage(page)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(
    'Cannot open the dashboard saved in this browser: It was saved by a different version',
  );
  await page.waitForTimeout(700);
  expect(await page.evaluate(read)).toEqual({ version: 99 });
  await openFolder(page, editing);
  await saved(page);
  await page.reload();
  await expect(speedItem(page)).toBeVisible();
});

test('a failing save shows its reason, editing goes on and the next change tries again', async ({
  page,
}) => {
  await page.evaluate(`
    const put = IDBObjectStore.prototype.put;
    window.full = true;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.full) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  `);
  await openFolder(page, editing);
  const failure = page
    .getByRole('alert')
    .filter({ hasText: "Not saved in this browser: the browser's storage is full" });
  await expect(failure).toBeVisible();
  await rename(page, 'velocity');
  await expect(failure).toBeVisible();

  await page.evaluate('window.full = false');
  await rename(page, 'pace', 'velocity');

  await saved(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'pace')).toBeVisible();
});
