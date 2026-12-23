import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { status, topLevelItems } from './editor';

const simhubdash = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

test('exports the loaded dashboard as a .simhubdash that opens again', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  const dashboard = page.getByRole('banner');
  await expect(dashboard.getByRole('heading', { name: 'Revision Endurance' })).toBeVisible();

  const download = page.waitForEvent('download');
  await dashboard.getByRole('button', { name: 'Export to SimHub' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Revision Endurance.simhubdash');
  const exported = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(exported);

  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(exported);
  await expect(dashboard.getByRole('heading', { name: 'Revision Endurance' })).toBeVisible();
  await expect(status(page)).toContainText('1024 × 768');
  await expect(
    page.getByRole('list', { name: 'Screens of Revision Endurance.djson' }).getByRole('button'),
  ).toHaveText(['Main', 'Garage']);
  await expect(topLevelItems(page)).toHaveCount(17);
});
