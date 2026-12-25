import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { readInput } from '../scripts/render/read-input';
import { readDashboardFolder } from '../src/model/dashboard-files';
import { parseDjson } from '../src/model/parse-djson';
import { renderOnPage } from './render-on-page';

const fixtures = [
  { folder: 'regression', includeWidgets: false },
  { folder: 'to-confirm', includeWidgets: false },
  { folder: 'revision-endurance/Revision Endurance', includeWidgets: true },
];

test.skip(process.platform !== 'linux', 'Screen baselines are generated and compared on Linux.');
test.describe.configure({ mode: 'parallel' });

for (const { folder, includeWidgets } of fixtures) {
  const files = readInput(fileURLToPath(new URL(`../fixtures/${folder}`, import.meta.url)));
  const read = readDashboardFolder(
    files.map(({ path, base64 }) => ({ path, bytes: Buffer.from(base64, 'base64') })),
  );
  if (!read.ok) throw new Error(read.error.message);
  const { main, widgets, folderName = main.name } = read.files;

  for (const file of includeWidgets ? [main, ...widgets] : [main]) {
    const fileName = `${file.name}.djson`;
    const widget = file === main ? null : fileName;
    const dashboard = widget === null ? folderName : `${folderName} - ${file.name}`;
    const parsed = parseDjson(file.djson.bytes, fileName);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const { BaseWidth, BaseHeight, Screens } = parsed.value;
    if (!Screens?.length) throw new Error(`No screens to compare in ${dashboard}.`);

    for (const [index, screen] of Screens.entries()) {
      const title = screen.Name || '(unnamed)';
      const screenName = `${String(index).padStart(2, '0')} ${title}`;
      const snapshot = `${dashboard} - ${screenName}`.replace(/[^\w .()-]+/g, '_');
      test(`${dashboard} / ${screenName}`, async ({ page }) => {
        const request = { files, widget, screen: String(index), live: null };
        const response = await renderOnPage(page, request);

        expect(response.ok ? null : response.error, 'Render page error').toBeNull();
        const canvas = page.locator(`canvas[data-screen-index="${String(index)}"]`);
        await expect(canvas).toBeVisible();
        await expect(canvas).toHaveAttribute('width', String(BaseWidth));
        await expect(canvas).toHaveAttribute('height', String(BaseHeight));
        await expect(canvas).toHaveScreenshot(`${snapshot}.png`, {
          scale: 'css',
          threshold: 0.01,
          maxDiffPixels: 0,
        });
      });
    }
  }
}

test("Revision Endurance's Main in static mode matches its render baseline", async ({ page }) => {
  // Room for the whole screen at 100 %.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page
    .getByLabel('Open a .simhubdash file')
    .setInputFiles(
      fileURLToPath(
        new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
      ),
    );
  await page.getByRole('radiogroup', { name: 'Canvas mode' }).getByText('Static').click();
  await page.getByRole('button', { name: 'Collapse screens and items' }).click();
  await page.getByRole('button', { name: 'Collapse properties and test values' }).click();
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  const canvas = page.getByRole('img', { name: 'Screen preview' });
  await expect(canvas).toHaveAttribute('width', '1024');
  await expect(canvas).toHaveAttribute('height', '768');
  // The floating bar lies over the canvas, and is no part of the render.
  await page.addStyleTag({ content: '[aria-label="Add an item"] { visibility: hidden; }' });
  await expect(canvas).toHaveScreenshot('Revision Endurance - 00 Main.png', {
    scale: 'css',
    threshold: 0.01,
    maxDiffPixels: 0,
  });
});
