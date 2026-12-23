import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { items, openProblems, status, toggle, topLevelItems, treeItem } from './editor';

const problems = fileURLToPath(new URL('./fixtures/Problems', import.meta.url));
const fixture = fileURLToPath(new URL('../fixtures/revision-endurance/', import.meta.url));
const folder = `${fixture}Revision Endurance`;
const simhubdash = `${fixture}Revision Endurance.simhubdash`;

async function expectRevisionEndurance(page: Page) {
  await expect(
    page.getByRole('banner').getByRole('heading', { name: 'Revision Endurance' }),
  ).toBeVisible();
  await expect(status(page)).toContainText('1024 × 768');

  const mainScreens = page.getByRole('list', { name: 'Screens of Revision Endurance.djson' });
  await expect(mainScreens.getByRole('button')).toHaveText(['Main', 'Garage']);
  await expect(mainScreens.getByRole('button', { name: 'Main' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await expect(topLevelItems(page)).toHaveCount(17);
  const gear = treeItem(page, 'GroupItem', 'Gear');
  await toggle(gear);
  await expect(gear.getByRole('treeitem', { name: 'TextItem gear has formulas' })).toBeVisible();
  const tower = treeItem(page, '[A-Za-z]+', 'timing tower');
  await toggle(tower);
  await toggle(tower.getByRole('treeitem', { name: /table labels/ }));
  await expect(
    tower.getByRole('treeitem').filter({ hasText: 'best label' }).first(),
  ).toBeAttached();

  await mainScreens.getByRole('button', { name: 'Garage' }).click();
  await expect(topLevelItems(page)).toHaveCount(2);
  await expect(items(page)).toContainText('ready');
  await expect(items(page)).toContainText('date');
}

async function expectRevisionEnduranceWidgets(page: Page) {
  const navigation = page.getByRole('navigation', { name: 'Screens' });
  for (const widget of ['Brake Indicator', 'Setting', 'Timing Row', 'Tyre Indicator']) {
    await expect(
      navigation.getByRole('heading', { name: `${widget}.djson (widget)` }),
    ).toBeVisible();
  }
  await page
    .getByRole('list', { name: 'Screens of Timing Row.djson' })
    .getByRole('button')
    .first()
    .click();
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

test('opens Revision Endurance from a .simhubdash file', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  await expectRevisionEndurance(page);
});

test('opens Revision Endurance from its folder, widgets included', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expectRevisionEndurance(page);
  await expectRevisionEnduranceWidgets(page);
});

test('opens Revision Endurance dropped from the OS as a .simhubdash file', async ({ page }) => {
  await page.goto('/');
  await osDrop(page, [simhubdash]);
  await expectRevisionEndurance(page);
});

test('opens Revision Endurance dropped from the OS as a folder', async ({ page }) => {
  await page.goto('/');
  await osDrop(page, [folder]);
  await expectRevisionEndurance(page);
  await expectRevisionEnduranceWidgets(page);
});

test('opens a .simhubdash from a drop without file system entries', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('region', { name: 'Open a dashboard' }).drop({ files: simhubdash });
  await expectRevisionEndurance(page);
});

test('shows warnings and unsupported items', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(problems);

  await expect(page.getByRole('banner').getByRole('heading', { name: 'Problems' })).toBeVisible();
  // Two import and font warnings, and two things the renderer could not draw.
  await expect(status(page).getByRole('button', { name: /problem/ })).toHaveText('4 problems');

  await openProblems(page);
  const warnings = page.getByRole('region', { name: 'Warnings', exact: true });
  await expect(warnings.getByRole('heading')).toHaveText('Warnings (2)');
  await expect(warnings.getByRole('listitem')).toHaveText([
    'Problems.djson: 2 items of type "DialGaugeItem" cannot be edited or drawn yet; kept unchanged.',
    `Problems.djson: 1 text item has Font "Arial", which is not one of the dashboard's loaded fonts (Turret Road); drawn with sans-serif.`,
  ]);

  await expect(
    page.getByRole('list', { name: 'Screens of Problems.djson' }).getByRole('button').first(),
  ).toHaveText('Main');
  const unsupported = items(page)
    .getByRole('treeitem')
    .filter({ hasText: /unsupported: \S*DialGaugeItem/ });
  await expect(unsupported).toHaveCount(2);
});

test('shows why a file cannot be opened', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles({
    name: 'broken.simhubdash',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.getByRole('alert')).toContainText('not a valid .simhubdash package');
});
