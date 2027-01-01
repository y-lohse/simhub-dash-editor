import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoConsoleErrors, topRow } from './canvas';
import { openTestValues } from './editor';

// 800 × 480: a text bound to drivername(1) at y 20–120.
const fixture = fileURLToPath(new URL('./fixtures/Leaderboard', import.meta.url));

expectNoConsoleErrors();

test("the leader's name is changed in the cars, and on the canvas", async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await openTestValues(page);
  const panel = page.getByRole('complementary', { name: 'Properties and test values' });
  await panel.getByRole('tab', { name: 'Cars' }).click();
  const cars = panel.getByRole('table', { name: 'Cars' });
  await cars.getByRole('row', { name: /Maya Reed/ }).click();
  const name = panel
    .getByRole('group', { name: 'Car fields' })
    .getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toHaveValue('Maya Reed');
  const before = await topRow(page);

  await name.fill('Zed');
  await expect(cars.getByRole('row', { name: /Zed/ })).toBeVisible();
  await expect.poll(() => topRow(page)).not.toBe(before);
});
