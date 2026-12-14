import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const corpus = fileURLToPath(new URL('../corpus/simhub-dash/', import.meta.url));
const folder = `${corpus}Revision Endurance`;
const simhubdash = `${corpus}Revision Endurance.simhubdash`;

test.skip(!existsSync(folder) || !existsSync(simhubdash), 'needs the corpus: run `npm run corpus`');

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
  await expect(items).toContainText('"timing tower"');
  await expect(items.getByText('"Gear"')).toBeVisible();

  await mainScreens.getByRole('button', { name: 'Garage' }).click();
  await expect(items.locator(':scope > li')).toHaveCount(2);
  await expect(items).toContainText('"ready"');
  await expect(items).toContainText('"date"');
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
  const navigation = page.getByRole('navigation', { name: 'Screens' });
  for (const widget of ['Brake Indicator', 'Setting', 'Timing Row', 'Tyre Indicator']) {
    await expect(
      navigation.getByRole('heading', { name: `${widget}.djson (widget)` }),
    ).toBeVisible();
  }
});

test('opens Revision Endurance dropped as a .simhubdash file', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('region', { name: 'Open a dashboard' }).drop({ files: simhubdash });
  await expectRevisionEndurance(page);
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
