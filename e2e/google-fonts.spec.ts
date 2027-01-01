import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type Route } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { saved, treeItem } from './editor';

// "Fonts" has the texts "lap" (Segoe UI) and "rpm" (Stint, which it bundles), and the widget file
// "Panel" with a text whose Font a formula names.
const fixture = fileURLToPath(new URL('./fixtures/Fonts', import.meta.url));
const recorded = (name: string) =>
  readFileSync(fileURLToPath(new URL(`./fixtures/google-fonts/${name}`, import.meta.url)));

const REPOSITORY = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const ANSWERS: Record<string, string> = {
  [`${REPOSITORY}/turretroad/METADATA.pb`]: 'turretroad.pb',
  [`${REPOSITORY}/turretroad/OFL.txt`]: 'turretroad-OFL.txt',
  [`${REPOSITORY}/turretroad/TurretRoad-Regular.ttf`]: 'TurretRoad-Regular.ttf',
  [`${REPOSITORY}/turretroad/TurretRoad-Bold.ttf`]: 'TurretRoad-Bold.ttf',
  [`${REPOSITORY}/oxanium/METADATA.pb`]: 'oxanium.pb',
  [`${REPOSITORY}/oxanium/OFL.txt`]: 'oxanium-OFL.txt',
  [`${REPOSITORY}/oxanium/Oxanium%5Bwght%5D.ttf`]: 'Oxanium[wght].ttf',
};

const family = (id: string, name: string, category: string) => ({
  id,
  family: name,
  subsets: ['latin', 'latin-ext'],
  weights: [400, 700],
  styles: ['normal'],
  category,
  license: 'OFL-1.1',
  type: 'google',
});
const catalogue = [
  family('turret-road', 'Turret Road', 'display'),
  family('oxanium', 'Oxanium', 'display'),
];

/** Answers for one address before the recorded one; null for none. */
type Answer = (route: Route, url: string) => Promise<void> | null;
let answer: Answer;
/** Every address outside the editor that the page asked for. */
let asked: string[];
let errors: string[];

test.beforeEach(async ({ page }) => {
  asked = [];
  errors = [];
  answer = () => null;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(
    (url) => url.hostname !== 'localhost',
    async (route) => {
      const url = route.request().url();
      asked.push(url);
      const own = answer(route, url);
      if (own !== null) {
        await own;
        return;
      }
      const headers = { 'access-control-allow-origin': '*' };
      const file = url.endsWith('.woff2') ? 'turret-road.woff2' : ANSWERS[url];
      if (url === 'https://api.fontsource.org/v1/fonts?type=google') {
        await route.fulfill({ json: catalogue, headers });
      } else if (file === undefined) await route.fulfill({ status: 404, headers });
      else await route.fulfill({ body: recorded(file), headers });
    },
  );
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const showFonts = (page: Page) => page.getByRole('tab', { name: 'Images & fonts' }).click();
const rows = (page: Page) =>
  page.getByRole('list', { name: 'Fonts', exact: true }).getByRole('listitem');
const chooser = (page: Page) => page.getByRole('dialog', { name: 'Add font' });
const fontField = (page: Page) =>
  page.getByLabel('Inspected item').getByLabel('Font', { exact: true });
async function press(page: Page, keys: string) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press(keys);
}

/** The weights of the page's fonts of a family. */
const faces = (page: Page, name: string) =>
  page.evaluate<string[]>(
    `[...document.fonts].filter(({ family }) => family === ${JSON.stringify(name)}).map(({ weight }) => weight).sort()`,
  );

test('a font is added from a text and applied to it, in one undo step', async ({
  page,
}, testInfo) => {
  // Nothing goes over the network until the chooser is opened.
  expect(asked).toEqual([]);
  await treeItem(page, 'TextItem', 'lap').click();
  await fontField(page).click();
  await page.getByRole('option', { name: 'Add font…' }).click();
  const search = chooser(page).getByRole('combobox', { name: 'Search' });
  await expect(search).toBeFocused();
  await search.fill('turret');
  await expect(chooser(page).getByRole('option')).toHaveCount(1);
  await search.press('Enter');
  await expect(chooser(page).getByRole('checkbox', { name: 'Bold', exact: true })).toBeChecked();
  await chooser(page).getByRole('button', { name: 'Use font' }).click();
  // React's development build takes seconds to draw all the settings anew on a busy machine.
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 20_000 });
  await expect(fontField(page)).toHaveValue('Turret Road');
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['400', '700']);

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const path = testInfo.outputPath('added.simhubdash');
  await (await downloaded).saveAs(path);
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  expect(entries['Fonts\\_SHFonts\\TurretRoad-Bold.ttf']).toEqual(
    new Uint8Array(recorded('TurretRoad-Bold.ttf')),
  );
  expect(Object.keys(entries)).toContain('Fonts\\Turret Road OFL.txt');
  expect(strFromU8(entries['Fonts\\Fonts.djson'] ?? new Uint8Array())).toContain(
    '"Font":"Turret Road"',
  );

  await showFonts(page);
  await expect(rows(page)).toHaveCount(2);
  await press(page, 'Control+z');
  await expect(rows(page)).toHaveCount(1);
  await expect(fontField(page)).toHaveValue('Segoe UI');
});

test('without a connection the chooser says so, and all else works', async ({ page }) => {
  await showFonts(page);
  answer = (route) => route.abort('internetdisconnected');
  await page.getByRole('button', { name: 'Add a font' }).click();
  await expect(chooser(page)).toContainText(
    'Google Fonts cannot be reached. Check the connection.',
  );

  answer = () => null;
  await chooser(page).getByRole('button', { name: 'Try again' }).click();
  await expect(chooser(page).getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await saved(page);

  // The dashboard opens, draws its font and takes edits with nothing reachable.
  answer = (route) => route.abort('internetdisconnected');
  asked = [];
  await page.reload();
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  await expect.poll(() => faces(page, 'Stint')).toEqual(['400']);
  await treeItem(page, 'TextItem', 'lap').click();
  await fontField(page).click();
  await page.getByRole('option', { name: 'Stint (Stint Ultra Condensed)' }).click();
  await expect(fontField(page)).toHaveValue('Stint');
  expect(asked).toEqual([]);
  // The browser itself logs the failed request.
  errors = errors.filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED'));
});
