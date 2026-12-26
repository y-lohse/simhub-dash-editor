import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems } from './editor';

const regression = fileURLToPath(new URL('../fixtures/regression', import.meta.url));

async function openImagesScreen(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(regression);
  await page
    .getByRole('list', { name: 'Screens of regression.djson' })
    .getByRole('button', { name: 'Images', exact: true })
    .click();
}

/** The canvas pixel at a point given in base pixels (the fixture is 1280 wide). */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate<number[]>(`(() => {
    const canvas = document.querySelector('canvas');
    const scale = canvas.width / 1280;
    const ctx = canvas.getContext('2d');
    return [...ctx.getImageData(Math.round(${String(x)} * scale), Math.round(${String(y)} * scale), 1, 1).data];
  })()`);

test("draws the dashboard's images", async ({ page }) => {
  await openImagesScreen(page);
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  // "ring (transparent), BackgroundColor": box 736, 307, 100 × 100, BackgroundColor #2060E0.
  // The centre is the background through the ring's hole; near the top edge is the green ring.
  // Polled: the first draw, which sizes the canvas, waits for an animation frame.
  await expect
    .poll(async () => (await pixel(page, 786, 357)).slice(0, 3))
    .toEqual([0x20, 0x60, 0xe0]);
  const [ringR = 0, ringG = 0, ringB = 0] = await pixel(page, 786, 318);
  expect(ringG).toBeGreaterThan(150);
  expect(Math.max(ringR, ringB)).toBeLessThan(120);
  await openProblems(page);
  await expect(page.getByRole('region', { name: 'Problem list' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Rendering warnings' })).toHaveCount(0);
});

test('draws the screen only once the images are decoded', async ({ page }) => {
  // Holds every createImageBitmap() until the test calls window.releaseImageDecodes().
  await page.addInitScript(`(() => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    window.releaseImageDecodes = release;
    const decode = window.createImageBitmap;
    window.createImageBitmap = (...args) => gate.then(() => decode(...args));
  })()`);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(regression);
  const canvasArea = page.getByRole('region', { name: 'Canvas' });
  const preview = page.getByRole('img', { name: 'Screen preview' });

  await expect(canvasArea).toHaveText('Loading images…');
  await expect(preview).toHaveCount(0);

  await page.evaluate('window.releaseImageDecodes()');
  await expect(preview).toBeVisible();
  await expect(canvasArea.getByText('Loading images…')).toHaveCount(0);
});
