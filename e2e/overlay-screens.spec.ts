import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTestValues } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Overlays', import.meta.url));

/** The colour of the screen canvas at a point of the 800 × 480 base area. */
const colourAt = async (page: Page, x: number, y: number) =>
  String(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return 'none';
      const scale = canvas.width / 800;
      const { data } = canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1);
      return [data[0], data[1], data[2]].join(',');
    })()`),
  );

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
});

test('the layer screens are drawn with the screen, the overlay while its input is on', async ({
  page,
}) => {
  // Race, with the background layer under it and the foreground layer over it.
  await expect.poll(() => colourAt(page, 250, 150)).toBe('255,0,0');
  await expect.poll(() => colourAt(page, 700, 400)).toBe('32,0,0');
  await expect.poll(() => colourAt(page, 50, 50)).toBe('0,0,255');
  await expect.poll(() => colourAt(page, 400, 240)).toBe('255,0,0');

  await openTestValues(page);
  const fuelAlert = page
    .getByRole('complementary', { name: 'Properties and test values' })
    .getByRole('group', {
      name: 'DataCorePlugin.GameData.CarSettings_FuelAlertActive',
      exact: true,
    })
    .getByRole('switch');
  await fuelAlert.check();
  await expect.poll(() => colourAt(page, 400, 240)).toBe('128,128,0');
  await expect.poll(() => colourAt(page, 250, 150)).toBe('255,0,0');

  await fuelAlert.uncheck();
  await expect.poll(() => colourAt(page, 400, 240)).toBe('255,0,0');
});
