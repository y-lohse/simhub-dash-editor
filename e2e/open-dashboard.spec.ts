import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

const corpus = fileURLToPath(new URL('../corpus/', import.meta.url));
const folder = `${corpus}simhub-dash/Revision Endurance`;
const simhubdash = `${corpus}simhub-dash/Revision Endurance.simhubdash`;
const uc10 = `${corpus}blumlaut-simhub-dashes/UC-10`;

test.skip(
  ![folder, simhubdash, uc10].every((path) => existsSync(path)),
  'needs the corpus: run `npm run corpus`',
);

const topLevelItem = (items: Locator, name: string) =>
  items.locator(':scope > li').filter({ hasText: `"${name}"` });

async function expectRevisionEndurance(page: Page) {
  const dashboard = page.getByRole('region', { name: 'Dashboard', exact: true });
  await expect(dashboard.getByRole('heading', { name: 'Revision Endurance' })).toBeVisible();
  await expect(dashboard).toContainText('1024 × 768');

  const mainScreens = page.getByRole('list', { name: 'Screens of Revision Endurance.djson' });
  await expect(mainScreens.getByRole('button')).toHaveText(['Main', 'Garage']);
  await expect(mainScreens.getByRole('button', { name: 'Main' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const items = page.getByRole('list', { name: 'Items' });
  await expect(items.locator(':scope > li')).toHaveCount(17);
  await expect(items.getByText('"Gear"')).toBeVisible();
  await expect(
    topLevelItem(items, 'Gear').locator('ul > li').filter({ hasText: '"gear"' }),
  ).toHaveText(
    /^TextItem "gear" · Left: 0 · Top: 0 · Width: 153 · Height: 140 .*· Text: "N".* · 1 binding$/,
  );
  await expect(topLevelItem(items, 'timing tower').locator('ul li')).toContainText([
    '"best label"',
  ]);

  await mainScreens.getByRole('button', { name: 'Garage' }).click();
  await expect(items.locator(':scope > li')).toHaveCount(2);
  await expect(items).toContainText('"ready"');
  await expect(items).toContainText('"date"');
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
  const items = page.getByRole('list', { name: 'Items' });
  await expect(items.locator(':scope > li')).toHaveCount(5);
  await expect(items).toContainText('"best"');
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

test('shows warnings and unsupported items (UC-10)', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(uc10);

  const dashboard = page.getByRole('region', { name: 'Dashboard', exact: true });
  await expect(dashboard.getByRole('heading', { name: 'Haltech UC-10' })).toBeVisible();
  await expect(dashboard).toContainText(/Folder\s*UC-10/);

  const warnings = page.getByRole('region', { name: 'Warnings' });
  const dDin = (file: string, count: number) =>
    `${file}: ${String(count)} text items have Font "D-DIN DINCondensed", which is not one of the dashboard's loaded fonts (D-DIN Condensed, New X Digital tfb); drawn with sans-serif.`;
  await expect(warnings.getByRole('heading')).toHaveText('Warnings (6)');
  await expect(warnings.getByRole('listitem')).toHaveText([
    'Haltech UC-10.djson: 7 items of type "DialGaugeItem" cannot be edited or drawn yet; kept unchanged.',
    dDin('Haltech UC-10.djson', 97),
    dDin('BlumAlerts.djson', 9),
    dDin('DoubleHeroWidget.djson', 29),
    dDin('HeroWidgets.djson', 46),
    dDin('TyreInfos.djson', 48),
  ]);

  await expect(
    page.getByRole('list', { name: 'Screens of Haltech UC-10.djson' }).getByRole('button').first(),
  ).toHaveText('Double Hero');
  const unsupported = page
    .getByRole('list', { name: 'Items' })
    .getByRole('listitem')
    .filter({ hasText: /^unsupported: \S*DialGaugeItem/ });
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
