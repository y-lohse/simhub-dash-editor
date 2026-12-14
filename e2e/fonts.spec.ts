import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const corpus = fileURLToPath(new URL('../corpus/', import.meta.url));
const revisionEndurance = `${corpus}simhub-dash/Revision Endurance.simhubdash`;
const uc10 = `${corpus}blumlaut-simhub-dashes/UC-10`;

test.skip(
  ![revisionEndurance, uc10].every((path) => existsSync(path)),
  'needs the corpus: run `npm run corpus`',
);

interface Face {
  family: string;
  weight: string;
  style: string;
  status: string;
}

// Strings, not functions: e2e/ compiles without the DOM types.
const faces = (page: Page) =>
  page.evaluate<Face[]>(
    '[...document.fonts].map(({ family, weight, style, status }) => ({ family, weight, style, status }))',
  );

/** Draws `text` in `font` and counts the pixels it inks. */
const ink = (page: Page, font: string, text: string) =>
  page.evaluate<number>(`(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 100;
    const ctx = canvas.getContext('2d');
    ctx.font = ${JSON.stringify(font)};
    ctx.fillText(${JSON.stringify(text)}, 0, 80);
    return ctx.getImageData(0, 0, 400, 100).data.filter((v, i) => i % 4 === 3 && v > 127).length;
  })()`);

const width = (page: Page, font: string, text: string) =>
  page.evaluate<number>(`(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = ${JSON.stringify(font)};
    return ctx.measureText(${JSON.stringify(text)}).width;
  })()`);

const warnings = (page: Page) => page.getByRole('region', { name: 'Warnings' }).getByRole('list');

test('loads the bundled fonts, with their weight range, before drawing', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();

  expect(await faces(page)).toEqual(
    expect.arrayContaining([
      { family: 'JetBrains Mono', weight: '100 800', style: 'normal', status: 'loaded' },
      { family: 'JetBrains Mono', weight: '100 800', style: 'italic', status: 'loaded' },
    ]),
  );
  // Monospaced: the bundled font is used, not a fallback.
  const mono = '48px "JetBrains Mono"';
  expect(await width(page, mono, 'iiii')).toBe(await width(page, mono, 'WWWW'));
  // The variable font's weight axis is used: Bold inks clearly more than Normal, Thin less.
  const normal = await ink(page, `400 ${mono}`, 'Lap 12');
  expect(await ink(page, `700 ${mono}`, 'Lap 12')).toBeGreaterThan(normal * 1.3);
  expect(await ink(page, `100 ${mono}`, 'Lap 12')).toBeLessThan(normal * 0.7);
  await expect(warnings(page).getByText(/text items? ha/)).toHaveCount(0);
});

test('draws the screen only once the fonts have loaded', async ({ page }) => {
  // Holds every FontFace.load() until the test calls window.releaseFontLoads().
  await page.addInitScript(`(() => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    window.releaseFontLoads = release;
    const load = FontFace.prototype.load;
    FontFace.prototype.load = function () {
      return gate.then(() => load.call(this));
    };
  })()`);
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
  const canvasArea = page.getByRole('region', { name: 'Canvas' });
  const preview = page.getByRole('img', { name: 'Screen preview' });

  await expect(canvasArea).toHaveText('Loading fonts…');
  await expect(preview).toHaveCount(0);

  await page.evaluate('window.releaseFontLoads()');
  await expect(preview).toBeVisible();
  await expect(canvasArea.getByText('Loading fonts…')).toHaveCount(0);
});

test('warns about fonts the dashboard does not bundle, and drops the previous fonts', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();

  await page.getByLabel('Open a dashboard folder').setInputFiles(uc10);
  await expect(page.getByRole('heading', { name: 'Haltech UC-10', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  await expect(warnings(page)).toContainText(
    `Haltech UC-10.djson: 97 text items have Font "D-DIN DINCondensed", which is not one of the dashboard's loaded fonts (D-DIN Condensed, New X Digital tfb); drawn with sans-serif.`,
  );
  const families = (await faces(page)).map((face) => face.family);
  expect(families).not.toContain('JetBrains Mono');
  expect(families).toContain('D-DIN Condensed');
});
