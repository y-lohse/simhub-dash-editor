import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openTestValues, saved, treeItem } from './editor';

const editing = fileURLToPath(new URL('./fixtures/Editing', import.meta.url));
const regression = fileURLToPath(new URL('../fixtures/regression', import.meta.url));

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Open another dashboard?' });
const startPage = (page: Page) => page.getByRole('region', { name: 'Open a dashboard' });
const speed = (page: Page) =>
  page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const openFolder = (page: Page, path: string) =>
  page.getByLabel('Open a dashboard folder').setInputFiles(path);
const speedItem = (page: Page) => treeItem(page, 'TextItem', 'speed');

async function rename(page: Page, to: string, from = 'speed') {
  await treeItem(page, 'TextItem', from).dblclick();
  await page.keyboard.type(to);
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'TextItem', to)).toBeVisible();
}

async function download(page: Page, testInfo: TestInfo, name: string, click: () => Promise<void>) {
  const downloaded = page.waitForEvent('download');
  await click();
  const path = testInfo.outputPath(name);
  await (await downloaded).saveAs(path);
  return Object.entries(unzipSync(new Uint8Array(readFileSync(path)))).map(
    ([entry, bytes]) => [entry, strFromU8(bytes, true)] as const,
  );
}

const exportFiles = (page: Page, testInfo: TestInfo, name: string) =>
  download(page, testInfo, name, () =>
    page.getByRole('button', { name: 'Export to SimHub' }).click(),
  );

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // A string: e2e/ compiles without the DOM types.
  await page.addInitScript(`
    window.sawStartPage = false;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Open a dashboard"]')) window.sawStartPage = true;
    }).observe(document, { childList: true, subtree: true });
  `);
  await page.goto('/');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('a reload brings the dashboard back with its changes and test values', async ({
  page,
}, testInfo) => {
  test.slow();
  await openFolder(page, editing);
  await rename(page, 'velocity');
  await openTestValues(page);
  await speed(page).fill('42');
  await page.getByRole('tab', { name: 'Cars' }).click();
  const cars = page.getByRole('table', { name: 'Cars' });
  await cars.getByRole('row', { name: /Maya Reed/ }).click();
  await page
    .getByRole('group', { name: 'Car fields' })
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Ada Fast');
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'Garage' })
    .click();
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  await saved(page);
  // The pictures show a count of frames.
  const written = async (name: string) =>
    (await exportFiles(page, testInfo, name)).filter(([entry]) => !entry.endsWith('.png'));
  const before = await written('before.simhubdash');
  await saved(page);

  // A dashboard saved by an earlier editor with Idle selected.
  await page.evaluate(`new Promise((done, reject) => {
    indexedDB.open('simhub-dash-editor').onsuccess = (event) => {
      const transaction = event.target.result.transaction('dashboard', 'readwrite');
      const store = transaction.objectStore('dashboard');
      const get = store.get('open');
      get.onsuccess = () => {
        get.result.testState.gameState = 'idle';
        store.put(get.result, 'open');
      };
      transaction.oncomplete = () => done();
      transaction.onabort = () => reject(transaction.error);
    };
  })`);
  await page.reload();

  await openTestValues(page);
  await expect(speed(page)).toHaveValue('42');
  await page.getByRole('tab', { name: 'Cars' }).click();
  await expect(cars.getByRole('row', { name: /Ada Fast/ })).toBeVisible();
  expect(await written('after.simhubdash')).toEqual(before);
  await expect(
    page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Race' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate('window.sawStartPage')).toBe(false);
  // The undo history is not saved.
  await page.keyboard.press('Control+z');
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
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

test('the status is not "saved" for a moment after a change', async ({ page }) => {
  await openFolder(page, editing);
  await saved(page);
  await page.evaluate(`
    new MutationObserver((records, observer) => {
      if (!document.querySelector('[aria-label="Items"]').textContent.includes('velocity')) return;
      window.statusWithChange = document.querySelector('[data-save-state]').dataset.saveState;
      observer.disconnect();
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  `);
  await rename(page, 'velocity');
  expect(await page.evaluate('window.statusWithChange')).toBe('saving');
});

test('saving says nothing', async ({ page }) => {
  await openFolder(page, editing);
  await saved(page);
  // Everything the top bar ever holds while the change is saved.
  await page.evaluate(`
    window.said = [];
    const header = document.querySelector('header');
    new MutationObserver(() => window.said.push(header.textContent)).observe(header, {
      childList: true, characterData: true, subtree: true,
    });
  `);
  await rename(page, 'velocity');
  await saved(page);
  const said = await page.evaluate<string[]>(
    `[...window.said, document.querySelector('header').textContent]`,
  );
  expect(said.join()).not.toMatch(/saved|saving/i);
  await expect(page.getByRole('alert')).toHaveCount(0);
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

test('opening another dashboard asks only about changes that were not exported', async ({
  page,
}, testInfo) => {
  test.slow();
  await openFolder(page, editing);
  await openTestValues(page);
  await speed(page).fill('42');

  // Changed test values alone do not make it ask, and start over.
  await openFolder(page, editing);
  await openTestValues(page);
  await expect(speed(page)).toHaveValue('0');
  await expect(dialog(page)).toHaveCount(0);

  // Undone back to the opened version.
  await rename(page, 'velocity');
  await page.keyboard.press('Control+z');
  await openFolder(page, regression);
  await expect(title(page)).not.toHaveText('Editing');
  await openFolder(page, editing);
  await expect(speedItem(page)).toBeVisible();

  // Cancel keeps everything, the undo history too.
  await rename(page, 'velocity');
  await openTestValues(page);
  await speed(page).fill('7');
  await openFolder(page, regression);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Control+z');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
  await expect(speed(page)).toHaveValue('7');

  // The unexported changes are still known after a reload.
  await saved(page);
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
  await openFolder(page, regression);
  await dialog(page).getByRole('button', { name: 'Open without exporting' }).click();
  await expect(title(page)).not.toHaveText('Editing');
  await saved(page);
  await page.reload();
  await expect(title(page)).not.toHaveText('Editing');

  await openFolder(page, editing);
  await rename(page, 'velocity');
  await openFolder(page, regression);
  const files = await download(page, testInfo, 'kept.simhubdash', () =>
    dialog(page).getByRole('button', { name: 'Export and open' }).click(),
  );
  expect(new Map(files).get('Editing\\Editing.djson')).toContain('"Name":"velocity"');
  await expect(title(page)).not.toHaveText('Editing');
});

test('an exported dashboard is replaced without asking, also after a reload', async ({
  page,
}, testInfo) => {
  await openFolder(page, editing);
  await rename(page, 'velocity');
  await exportFiles(page, testInfo, 'exported.simhubdash');
  await saved(page);
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();

  await openFolder(page, regression);

  await expect(title(page)).not.toHaveText('Editing');
  await expect(dialog(page)).toHaveCount(0);
});

test('a broken file asks nothing and leaves the saved dashboard in place', async ({ page }) => {
  await openFolder(page, editing);
  await rename(page, 'velocity');

  await page.getByLabel('Open a .simhubdash file').setInputFiles({
    name: 'broken.simhubdash',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip'),
  });

  await expect(page.getByRole('alert')).toContainText('Cannot open this dashboard');
  await expect(dialog(page)).toHaveCount(0);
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
