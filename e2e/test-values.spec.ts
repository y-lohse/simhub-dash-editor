import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openTestValues } from './editor';

// 800 × 480: texts bound to SpeedKmh in the top row, the gear text below, and a white box at
// (40–200, 280–440) shown by LapInvalidated.
const fixture = fileURLToPath(new URL('./fixtures/TestValues', import.meta.url));

/** The canvas pixels in the row of the speed texts. */
const speedText = (page: Page) =>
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

/** The red channel in the box shown by LapInvalidated. */
const boxRed = (page: Page) =>
  page.evaluate<number>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return -1;
    const ratio = canvas.width / 800;
    return canvas.getContext('2d').getImageData(120 * ratio, 360 * ratio, 1, 1).data[0];
  })()`);

expectNoConsoleErrors();

test('a test value changes the canvas, and reset restores it', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(() => boxRed(page)).toBe(0);
  await openTestValues(page);
  const panel = page.getByRole('complementary', { name: 'Properties and test values' });
  const speed = panel.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await expect(speed).toHaveValue('0');
  const start = await speedText(page);

  await speed.fill('212.5');
  await expect.poll(() => speedText(page)).not.toBe(start);
  const invalidated = panel.getByRole('switch', {
    name: 'DataCorePlugin.GameData.LapInvalidated',
  });
  await invalidated.check();
  await expect.poll(() => boxRed(page)).toBe(255);

  await panel.getByRole('button', { name: 'Reset all' }).click();
  await expect(speed).toHaveValue('0');
  await expect(invalidated).not.toBeChecked();
  await expect.poll(() => boxRed(page)).toBe(0);
  await expect.poll(() => speedText(page)).toBe(start);
});
