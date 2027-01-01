import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openTestValues } from './editor';

// 800 × 480: a text bound to drivername(1) at y 20–120.
const fixture = fileURLToPath(new URL('./fixtures/Leaderboard', import.meta.url));

/** The canvas pixels of the leader's name. */
const leaderName = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const row = document.createElement('canvas');
    row.width = 760;
    row.height = 100;
    row.getContext('2d').drawImage(
      canvas, 20 * ratio, 20 * ratio, 760 * ratio, 100 * ratio, 0, 0, 760, 100);
    return row.toDataURL();
  })()`);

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
  const before = await leaderName(page);

  await name.fill('Zed');
  await expect(cars.getByRole('row', { name: /Zed/ })).toBeVisible();
  await expect.poll(() => leaderName(page)).not.toBe(before);
});
