import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const corpus = fileURLToPath(new URL('../corpus/', import.meta.url));
const simhubdash = `${corpus}simhub-dash/Revision Endurance.simhubdash`;
const uc10 = `${corpus}blumlaut-simhub-dashes/UC-10`;

test.skip(
  ![simhubdash, uc10].every((path) => existsSync(path)),
  'needs the corpus: run `npm run corpus`',
);
test.use({ deviceScaleFactor: 2, viewport: { width: 1000, height: 900 } });

test('draws the selected screen scaled to fit, at device resolution', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(simhubdash);
  const canvasArea = page.getByRole('region', { name: 'Canvas' });
  const canvas = page.getByRole('img', { name: 'Screen preview' });
  // Revision Endurance is 1024 × 768: wider than tall, so at this viewport the width limits it.
  // The section has a 1 px border on each side. The canvas is sized by its first draw, which
  // waits for an animation frame, so it shows at its default size first.
  await expect
    .poll(async () => {
      const [section, box] = await Promise.all([canvasArea.boundingBox(), canvas.boundingBox()]);
      return section === null || box === null ? null : section.width - 2 - box.width;
    })
    .toBeCloseTo(0, 0);

  const section = await canvasArea.boundingBox();
  const box = await canvas.boundingBox();
  if (section === null || box === null) throw new Error('The canvas is not laid out');
  expect(box.width).toBeCloseTo(section.width - 2, 0);
  expect(box.width / box.height).toBeCloseTo(1024 / 768, 2);
  // Two device pixels per CSS pixel.
  await expect(canvas).toHaveAttribute('width', String(Math.round(box.width * 2)));
  await expect(canvas).toHaveAttribute('height', String(Math.round(box.height * 2)));

  await page.setViewportSize({ width: 1000, height: 400 });
  // Now the height limits it: 70% of the viewport.
  await expect.poll(async () => (await canvas.boundingBox())?.height).toBeCloseTo(280, 0);
  await expect(canvas).toHaveAttribute('height', '560');
  await expect(canvas).toHaveAttribute('width', String(Math.round(((280 * 1024) / 768) * 2)));
});

test('lists what the renderer could not draw', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(uc10);
  await page
    .getByRole('list', { name: 'Screens of Haltech UC-10.djson' })
    .getByRole('button', { name: 'Classic' })
    .click();
  await expect(
    page.getByRole('list', { name: 'Rendering warnings' }).getByRole('listitem'),
  ).toHaveText([
    'The screen\'s background image "classic1280x480" (Background) is not drawn yet.',
    'TextItem "FUEL_LABEL" has a text shadow (ShadowDepth, ShadowBlur), which is not drawn yet.',
    'TextItem "ODO_LABEL" has a text shadow (ShadowDepth, ShadowBlur), which is not drawn yet.',
    'TextItem "GEAR_LABEL" has a text shadow (ShadowDepth, ShadowBlur), which is not drawn yet.',
  ]);
});
