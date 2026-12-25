import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems } from './editor';

const problems = fileURLToPath(new URL('./fixtures/Problems', import.meta.url));
const simhubdash = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

test.use({ deviceScaleFactor: 2, viewport: { width: 1100, height: 900 } });

/** The room the canvas has, inside the 16 px margin of its region. */
async function room(page: Page) {
  const area = await page.getByRole('region', { name: 'Canvas' }).boundingBox();
  if (area === null) throw new Error('The canvas area is not laid out');
  return { width: area.width - 32, height: area.height - 32 };
}

/** How far the canvas is from filling its room on the tighter side, and its aspect ratio. */
async function fit(page: Page) {
  const box = await page.getByRole('img', { name: 'Screen preview' }).boundingBox();
  if (box === null) throw new Error('The canvas is not laid out');
  const { width, height } = await room(page);
  return {
    box,
    slack: Math.round(Math.min(width - box.width, height - box.height)),
    ratio: (box.width / box.height).toFixed(2),
  };
}

const fitted = { slack: 0, ratio: (1024 / 768).toFixed(2) };

test('draws the selected screen scaled to fit, at device resolution', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  const canvas = page.getByRole('img', { name: 'Screen preview' });
  // At this viewport the width between the panels limits it. The canvas is sized by its first
  // draw, which waits for an animation frame, so it shows at its default size first.
  await expect.poll(async () => fit(page)).toMatchObject(fitted);
  const { box } = await fit(page);
  expect(box.width).toBeCloseTo((await room(page)).width, 0);
  // Two device pixels per CSS pixel.
  await expect(canvas).toHaveAttribute('width', String(Math.round(box.width * 2)));
  await expect(canvas).toHaveAttribute('height', String(Math.round(box.height * 2)));

  await page.setViewportSize({ width: 1100, height: 400 });
  // Now the height limits it.
  await expect.poll(async () => fit(page)).toMatchObject(fitted);
  const low = (await fit(page)).box;
  expect(low.height).toBeCloseTo((await room(page)).height, 0);
  await expect(canvas).toHaveAttribute('height', String(Math.round(low.height * 2)));
  await expect(canvas).toHaveAttribute('width', String(Math.round(low.width * 2)));
});

test('the canvas follows the space the panels leave', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  await expect.poll(async () => fit(page)).toMatchObject(fitted);
  const before = (await fit(page)).box.width;

  await page.getByRole('separator', { name: 'Resize screens and items' }).press('ArrowRight');
  await expect.poll(async () => (await fit(page)).box.width).toBeLessThan(before);
  await expect.poll(async () => fit(page)).toMatchObject(fitted);

  await page.getByRole('button', { name: 'Collapse screens and items' }).click();
  await page.getByRole('button', { name: 'Collapse properties and test values' }).click();
  await expect.poll(async () => (await fit(page)).box.width).toBeGreaterThan(before);
  await expect.poll(async () => fit(page)).toMatchObject(fitted);
});

test('lists what the renderer could not draw', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(problems);
  await page
    .getByRole('list', { name: 'Screens of Problems.djson' })
    .getByRole('button', { name: 'Main' })
    .click();
  await openProblems(page);
  await expect(
    page.getByRole('list', { name: 'Rendering warnings' }).getByRole('listitem'),
  ).toHaveText([
    'The screen\'s background image "track-map" (Background) is not loaded (see the dashboard\'s warnings); it is not drawn.',
    'TextItem "label" has a text shadow (ShadowDepth, ShadowBlur), which is not drawn yet.',
  ]);
});
