import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const simhubdash = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

test('exports the loaded dashboard as a .simhubdash that opens again', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  const dashboard = page.getByRole('region', { name: 'Dashboard', exact: true });
  await expect(dashboard.getByRole('heading', { name: 'Revision Endurance' })).toBeVisible();

  const download = page.waitForEvent('download');
  await dashboard.getByRole('button', { name: 'Export .simhubdash' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Revision Endurance.simhubdash');
  const exported = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(exported);

  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(exported);
  await expect(dashboard.getByRole('heading', { name: 'Revision Endurance' })).toBeVisible();
  await expect(dashboard).toContainText('1024 × 768');
  await expect(
    page.getByRole('list', { name: 'Screens of Revision Endurance.djson' }).getByRole('button'),
  ).toHaveText(['Main', 'Garage']);
  await expect(page.getByRole('list', { name: 'Items' }).locator(':scope > li')).toHaveCount(17);
});
