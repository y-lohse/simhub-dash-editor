import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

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
  // The dashboard's own font, upright and italic, with its whole weight range.
  expect(
    await page.evaluate(
      `[...document.fonts].map(({ family, weight, style, status }) => [family, weight, style, status].join()).sort()`,
    ),
  ).toEqual(
    expect.arrayContaining([
      'JetBrains Mono,100 800,italic,loaded',
      'JetBrains Mono,100 800,normal,loaded',
    ]),
  );
});
