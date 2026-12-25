import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { items, status, toggle, topLevelItems, treeItem } from './editor';

// The items of this fixture are described in select-items.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));
const enduranceFolder = new URL('../fixtures/revision-endurance/', import.meta.url);
const simhubdash = fileURLToPath(new URL('Revision Endurance.simhubdash', enduranceFolder));

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const hovered = (page: Page) => page.getByTestId('hover-outline');
const padlock = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rectangle = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

/** Where a dashboard point is on the page. The whole screen must be in view. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

const click = async (page: Page, x: number, y: number) =>
  page.mouse.click(...(await at(page, x, y)));

/** Checks that the canvas outlines exactly these items, and that the list has the same selected. */
async function expectSelected(page: Page, ...paths: string[]) {
  const sorted = [...paths].sort();
  const attributes = (selector: string, name: string) =>
    page.evaluate<string[]>(
      `[...document.querySelectorAll('${selector}')].map((e) => e.getAttribute('${name}')).sort()`,
    );
  await expect
    .poll(() => attributes('[data-testid="selected-outline"]', 'data-path'))
    .toEqual(sorted);
  await expect
    .poll(() => attributes('[role="treeitem"][aria-selected="true"]', 'data-value'))
    .toEqual(sorted);
}

// On "front" where it covers "panel".
const OVERLAP = [200, 130] as const;
// The centre of "needle", in the turned group "cluster".
const NEEDLE = [526.5, 103.4] as const;

test('a click and hovering go through a locked item, until the lock is undone', async ({
  page,
}) => {
  await open(page);
  await padlock(page, 'Lock front').click();
  await expect(padlock(page, 'Unlock front')).toBeVisible();
  await expectSelected(page);
  await page.mouse.move(...(await at(page, ...OVERLAP)));
  await expect(hovered(page)).toHaveAttribute('data-path', '0');
  await click(page, ...OVERLAP);
  await expectSelected(page, '0');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(padlock(page, 'Lock front')).toBeVisible();
  await click(page, 760, 20);
  await click(page, ...OVERLAP);
  await expectSelected(page, '1');
});

test('box selection, select all and double-click skip locked items', async ({ page }) => {
  await open(page);
  await padlock(page, 'Lock panel').click();
  await padlock(page, 'Lock rows').click();

  // A drag that starts on a locked item draws a box.
  await page.mouse.move(...(await at(page, 60, 60)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...OVERLAP)), { steps: 5 });
  await expect(page.getByTestId('selection-box')).toBeVisible();
  await page.mouse.up();
  await expectSelected(page, '1');

  await page.keyboard.press('ControlOrMeta+a');
  await expectSelected(page, '1', '2', '4', '5', '6');

  // "row" is in the locked layer.
  await click(page, 760, 20);
  await page.mouse.dblclick(...(await at(page, 60, 315)));
  await expect(hovered(page)).toHaveCount(0);
  await expectSelected(page);

  // A locked widget selected in the list is not opened.
  await padlock(page, 'Lock gauge').click();
  await treeItem(page, 'WidgetItem', 'gauge').click();
  await page.mouse.dblclick(...(await at(page, 730, 410)));
  await expectSelected(page);
  await expect(treeItem(page, 'WidgetItem', 'gauge')).toBeVisible();
});

test('a click on a locked child selects its group, and never the child', async ({ page }) => {
  await open(page);
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await padlock(page, 'Lock needle').click();

  await click(page, ...NEEDLE);
  await expectSelected(page, '2');
  await page.mouse.dblclick(...(await at(page, ...NEEDLE)));
  await expectSelected(page, '2');
  await page.keyboard.down('ControlOrMeta');
  await click(page, ...NEEDLE);
  await page.keyboard.up('ControlOrMeta');
  await expectSelected(page, '2');
  // Also with the selection inside the group.
  await treeItem(page, 'GroupItem', 'inner').click();
  await click(page, ...NEEDLE);
  await expectSelected(page, '2');
});

test('a locked item selected in the list is outlined and can be edited and renamed', async ({
  page,
}) => {
  await open(page);
  await padlock(page, 'Lock front').click();
  await rectangle(page, 'front').click();
  await expectSelected(page, '1');

  const left = page.getByRole('textbox', { name: 'Left' });
  await left.fill('170');
  await left.press('Enter');
  await expect(left).toHaveValue('170');

  await rectangle(page, 'front').dblclick();
  const name = items(page).getByRole('textbox');
  await name.fill('frame');
  await name.press('Enter');
  await expect(padlock(page, 'Unlock frame')).toBeVisible();
  await expectSelected(page, '1');
});

test('the padlock is a button that neither selects nor renames, also by keyboard', async ({
  page,
}) => {
  await open(page);
  await page.mouse.move(0, 0);
  await expect(padlock(page, 'Lock panel')).toHaveCSS('opacity', '0');
  await rectangle(page, 'panel').hover();
  await expect(padlock(page, 'Lock panel')).toHaveCSS('opacity', '1');

  await padlock(page, 'Lock panel').dblclick();
  await expect(items(page).getByRole('textbox')).toHaveCount(0);
  await expectSelected(page);

  // From the row, Tab reaches its padlock.
  await rectangle(page, 'front').click();
  await rectangle(page, 'front').press('Tab');
  await expect(padlock(page, 'Lock front')).toBeFocused();
  await expect(padlock(page, 'Lock front')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Space');
  await expect(padlock(page, 'Unlock front')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(padlock(page, 'Lock front')).toBeFocused();
  await expectSelected(page, '1');
});

test('an item in a locked container says so', async ({ page }) => {
  await open(page);
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await toggle(treeItem(page, 'GroupItem', 'inner'));
  await padlock(page, 'Lock cluster').click();
  const hint = 'Locked on the canvas because its container “cluster” is locked.';
  await page.mouse.move(0, 0);
  for (const name of ['Lock needle', 'Lock dot']) {
    await expect(padlock(page, name)).toHaveAttribute('title', hint);
    await expect(padlock(page, name)).toHaveAccessibleDescription(hint);
    await expect(padlock(page, name)).toHaveCSS('opacity', '0.45');
  }
  await click(page, ...NEEDLE);
  await expectSelected(page);
});

test('Shift + Cmd/Ctrl + L locks all the selected items, or unlocks them all', async ({ page }) => {
  await open(page);
  await padlock(page, 'Lock panel').click();
  await rectangle(page, 'panel').click();
  await rectangle(page, 'front').click({ modifiers: ['ControlOrMeta'] });
  await expectSelected(page, '0', '1');

  await page.keyboard.press('ControlOrMeta+Shift+L');
  await expect(padlock(page, 'Unlock panel')).toBeVisible();
  await expect(padlock(page, 'Unlock front')).toBeVisible();
  await expectSelected(page, '0', '1');

  // One step undoes it.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(padlock(page, 'Unlock panel')).toBeVisible();
  await expect(padlock(page, 'Lock front')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+Shift+L');
  await expect(padlock(page, 'Unlock front')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+L');
  await expect(padlock(page, 'Lock panel')).toBeVisible();
  await expect(padlock(page, 'Lock front')).toBeVisible();
  await expectSelected(page, '0', '1');
});

test('the shortcut does nothing in a text field, in Preview or with a menu or dialog', async ({
  page,
}) => {
  await open(page);
  await rectangle(page, 'front').click();
  const unchanged = async () => {
    await expect(padlock(page, 'Lock front')).toBeVisible();
  };
  const press = () => page.keyboard.press('ControlOrMeta+Shift+L');

  await rectangle(page, 'front').dblclick();
  await press();
  await items(page).getByRole('textbox').press('Escape');
  await unchanged();

  await page.getByRole('button', { name: 'Preview' }).click();
  await press();
  await page.keyboard.press('Escape');
  await unchanged();

  await page.getByRole('banner').getByRole('button', { name: 'File' }).click();
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await press();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await unchanged();

  // Opening another dashboard over an edited one asks first.
  await press();
  await padlock(page, 'Unlock front').click();
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(page.getByRole('dialog')).toBeVisible();
  await press();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await unchanged();
});

/** The files of the package the Export button downloads, as text. */
async function exported(page: Page, testInfo: TestInfo, name: string) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const path = testInfo.outputPath(name);
  await (await download).saveAs(path);
  return Object.entries(unzipSync(new Uint8Array(readFileSync(path))))
    .filter(([file]) => file.endsWith('.djson'))
    .map(([file, bytes]) => [file, JSON.parse(strFromU8(bytes).replace(/^\uFEFF/, ''))] as const);
}

test("Revision Endurance's locked items show as locked, and export as they were", async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  await expect(status(page)).toContainText('1024 × 768');
  await expect(topLevelItems(page)).toHaveCount(17);
  await expect(items(page).getByRole('button', { name: /^Unlock / })).toHaveCount(15);

  const source = Object.entries(unzipSync(new Uint8Array(readFileSync(simhubdash))))
    .filter(([file]) => file.endsWith('.djson'))
    .map(([file, bytes]) => [file, JSON.parse(strFromU8(bytes).replace(/^\uFEFF/, ''))] as const);
  // Compared as text, so that the order of the keys counts.
  const sorted = (files: readonly (readonly [string, unknown])[]) =>
    JSON.stringify([...files].sort(([a], [b]) => a.localeCompare(b)));
  expect(sorted(await exported(page, testInfo, 'unedited.simhubdash'))).toBe(sorted(source));
});
