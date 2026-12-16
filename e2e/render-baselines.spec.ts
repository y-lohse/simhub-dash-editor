import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { RenderRequest, RenderResponse } from '../scripts/render/protocol';
import { readInput } from '../scripts/render/read-input';
import { readDashboardFolder } from '../src/model/dashboard-files';
import { parseDjson } from '../src/model/parse-djson';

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
        const request: RenderRequest = { files, widget, screen: String(index) };
        let error: string | null | undefined;
        await page.exposeFunction('renderRequest', () => request);
        await page.exposeFunction('renderResponse', (response: RenderResponse) => {
          error = response.ok ? null : response.error;
        });
        await page.goto('/scripts/render/page.html');

        await expect
          .poll(() => error, { message: 'Render page finished without error' })
          .toBeNull();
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
