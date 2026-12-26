import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems } from './editor';

const regression = fileURLToPath(new URL('../fixtures/regression', import.meta.url));
const problems = fileURLToPath(new URL('./fixtures/Problems', import.meta.url));
const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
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

const warnings = (page: Page) =>
  page.getByRole('region', { name: 'Warnings', exact: true }).getByRole('list');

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
  await openProblems(page);
  await expect(page.getByRole('region', { name: 'Warnings', exact: true })).toBeVisible();
  await expect(warnings(page).getByText(/text items? ha/)).toHaveCount(0);
});

test('draws the derived D-DIN family with the bundled ink and no font warning', async ({
  page,
}) => {
  const text = 'D-DIN 0123456789';
  await page.addInitScript(`(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (text === ${JSON.stringify(text)}) window.dinWidth = this.measureText(text).width;
      return fillText.call(this, text, ...args);
    };
  })()`);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(regression);
  await page.getByRole('button', { name: 'Text fonts and wrapping', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();

  const bundledWidth = await width(page, '700 32px "D-DIN DINCondensed"', text);
  const fallbackWidth = await width(page, '700 32px sans-serif', text);
  expect(Math.abs(bundledWidth - fallbackWidth)).toBeGreaterThan(10);
  await expect.poll(() => page.evaluate<number>('window.dinWidth')).toBeCloseTo(bundledWidth, 3);
  expect(
    await page.evaluate<string>(`[...document.fonts].find(face =>
    face.family === 'D-DIN DINCondensed' && face.weight === '700' &&
    face.style === 'normal' && face.status === 'loaded')?.stretch`),
  ).toBe('75%');
  await openProblems(page);
  await expect(warnings(page)).not.toContainText('Font "D-DIN DINCondensed"');
  await expect(warnings(page)).toContainText('Font "Arial"');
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

  await page.getByLabel('Open a dashboard folder').setInputFiles(problems);
  await expect(page.getByRole('heading', { name: 'Problems', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  await openProblems(page);
  await expect(warnings(page)).toContainText(
    `Problems.djson: 1 text item has Font "Arial", which is not one of the dashboard's loaded fonts (Turret Road); drawn with sans-serif.`,
  );
  const families = (await faces(page)).map((face) => face.family);
  expect(families).not.toContain('JetBrains Mono');
  expect(families).toContain('Turret Road');
});
