import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { withoutUserFiles } from './user-files';
import { fileName, fileRow, items, screenNames, screensOf, status, topLevelItems } from './editor';

const fixture = fileURLToPath(new URL('../fixtures/revision-endurance/', import.meta.url));
const folder = `${fixture}Revision Endurance`;
const simhubdash = `${fixture}Revision Endurance.simhubdash`;

async function expectRevisionEndurance(page: Page) {
  await expect(
    page.getByRole('banner').getByRole('heading', { name: 'Revision Endurance' }),
  ).toBeVisible();
  await expect(status(page)).toContainText('1024 × 768');

  const mainScreens = screensOf(page, 'Revision Endurance');
  await expect(screenNames(page, 'Revision Endurance')).toHaveText(['Main', 'Garage']);
  await expect(mainScreens.getByRole('treeitem', { name: 'Main' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(topLevelItems(page)).toHaveCount(17);
}

async function expectRevisionEnduranceWidgets(page: Page) {
  for (const widget of ['Brake Indicator', 'Setting', 'Timing Row', 'Tyre Indicator']) {
    await expect(fileRow(page, widget)).toBeVisible();
  }
  await fileName(page, 'Timing Row').click();
  await expect(topLevelItems(page)).toHaveCount(5);
  await expect(items(page)).toContainText('best');
}

/**
 * Drops files the way the OS does, through Chromium's input pipeline, so the drop carries real
 * file system entries (a DataTransfer built in the page has none).
 */
async function osDrop(page: Page, paths: string[]) {
  const box = await page.getByRole('region', { name: 'Open a dashboard' }).boundingBox();
  if (box === null) throw new Error('The drop zone is not visible');
  const cdp = await page.context().newCDPSession(page);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', { type, ...point, data });
  }
}

/** Dropped files can be written once the user allows it, which this Chromium never does. */
async function expectSavingRefused(page: Page, name: string) {
  await expect(page.getByRole('alert')).toHaveText(`Changes are not saved to ${name}`);
  await expect(page.getByRole('button', { name: 'Allow saving' })).toBeVisible();
}

test('opens a folder with widgets, then a .simhubdash from the File menu', async ({ page }) => {
  await withoutUserFiles(page);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expectRevisionEnduranceWidgets(page);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open .simhubdash…' }).click();
  await (await chooser).setFiles(simhubdash);
  await expectRevisionEndurance(page);
});

test('opens Revision Endurance dropped from the OS as a folder', async ({ page }) => {
  await page.goto('/');
  await osDrop(page, [folder]);
  await expectRevisionEndurance(page);
  await expectSavingRefused(page, 'Revision Endurance');
  await expectRevisionEnduranceWidgets(page);
});
