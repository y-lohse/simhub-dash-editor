import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test';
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
/** As long as the real one. */
const catalogue = [
  family('turret-road', 'Turret Road', 'display'),
  family('oxanium', 'Oxanium', 'display'),
  ...Array.from({ length: 1998 }, (_, i) => {
    const number = String(i).padStart(4, '0');
    return family(`family-${number}`, `Family ${number}`, i % 2 === 0 ? 'serif' : 'monospace');
  }),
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
const search = (page: Page) => chooser(page).getByRole('combobox', { name: 'Search' });
const options = (page: Page) =>
  chooser(page).getByRole('listbox', { name: 'Fonts' }).getByRole('option');
const weight = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('checkbox', { name, exact: true });
const fontField = (page: Page) =>
  page.getByLabel('Inspected item').getByLabel('Font', { exact: true });

/** Opens the chooser in the tab and the weights of the family, by keyboard. */
async function choose(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add a font' }).click();
  await expect(search(page)).toBeFocused();
  await search(page).fill(name);
  await expect(options(page)).toHaveCount(1);
  await search(page).press('Enter');
  await expect(page.getByRole('group', { name: 'Weights and italics' })).toBeVisible();
}
const add = async (page: Page) => {
  await chooser(page).getByRole('button', { name: 'Add font', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
async function act(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}
async function press(page: Page, keys: string) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press(keys);
}

async function download(page: Page, testInfo: TestInfo, name: string) {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const path = testInfo.outputPath(name);
  await (await downloaded).saveAs(path);
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  return {
    path,
    // Without the preview pictures, which every changed dashboard gets.
    names: Object.keys(entries).filter((entry) => !/\.djson(\.\d+)?(\.png)?$/.test(entry)),
    bytes: (entry: string) => entries[`Fonts\\${entry}`],
    text: (entry: string) => strFromU8(entries[`Fonts\\${entry}`] ?? new Uint8Array()),
  };
}
const bundled = ['Fonts\\_SHFonts\\StintUltraCondensed-Regular.ttf', 'Fonts\\Stint-OFL.txt'];

/** The weights of the page's fonts of a family. */
const faces = (page: Page, name: string) =>
  page.evaluate<string[]>(
    `[...document.fonts].filter(({ family }) => family === ${JSON.stringify(name)}).map(({ weight }) => weight).sort()`,
  );

test('a family with two weights is added, applied, reloaded and exported', async ({
  page,
}, testInfo) => {
  test.slow();
  await showFonts(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('Stint Ultra Condensed');
  await expect(rows(page)).toContainText('Texts name it “Stint”');
  // The text of the main file, and the formula of the widget's.
  await expect(rows(page)).toContainText('2 uses');
  expect(asked).toEqual([]);

  await choose(page, 'turret');
  await expect(weight(page, 'Regular')).toBeChecked();
  await expect(weight(page, 'Bold')).toBeChecked();
  await expect(weight(page, 'Medium')).not.toBeChecked();
  await add(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText('Turret Road');
  await expect(rows(page).nth(1)).toContainText('Regular, Bold');
  await expect(rows(page).nth(1)).toContainText('not used');
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['400', '700']);
  // The samples left the page with the chooser.
  expect(await page.evaluate(`[...document.fonts].some((f) => f.family.includes('sample'))`)).toBe(
    false,
  );

  // One step, there and back.
  await press(page, 'Control+z');
  await expect(rows(page)).toHaveCount(1);
  await press(page, 'Control+Shift+z');
  await expect(rows(page)).toHaveCount(2);

  await page.getByRole('tab', { name: 'Items' }).click();
  await treeItem(page, 'TextItem', 'lap').click();
  await fontField(page).click();
  await page.getByRole('option', { name: 'Turret Road' }).click();
  await expect(fontField(page)).toHaveValue('Turret Road');
  await saved(page);
  const requests = asked.length;

  await page.reload();
  await showFonts(page);
  await expect(rows(page).nth(1)).toContainText('1 use');
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['400', '700']);
  const exported = await download(page, testInfo, 'added.simhubdash');
  expect(exported.names.sort()).toEqual(
    [
      ...bundled,
      'Fonts\\_SHFonts\\TurretRoad-Bold.ttf',
      'Fonts\\_SHFonts\\TurretRoad-Regular.ttf',
      'Fonts\\Turret Road OFL.txt',
    ].sort(),
  );
  expect(exported.bytes('_SHFonts\\TurretRoad-Bold.ttf')).toEqual(
    new Uint8Array(recorded('TurretRoad-Bold.ttf')),
  );
  expect(exported.text('Turret Road OFL.txt')).toBe(recorded('turretroad-OFL.txt').toString());
  expect(exported.text('Fonts.djson')).toContain('"Font":"Turret Road"');

  // The exported file opens with it.
  await page.getByLabel('Open a .simhubdash file').setInputFiles(exported.path);
  await showFonts(page);
  await expect(rows(page).nth(1)).toContainText('1 use');
  expect(asked).toHaveLength(requests);
});

test('a font chosen for a text is added and applied in one step', async ({ page }) => {
  test.slow();
  await treeItem(page, 'TextItem', 'lap').click();
  await fontField(page).click();
  await page.getByRole('option', { name: 'Add font…' }).click();
  await expect(search(page)).toBeFocused();
  // Its own keys only: the selected item stays.
  await search(page).fill('oxanium');
  await search(page).press('Enter');
  // A variable font: one file.
  const all = weight(page, 'Upright, all weights from ExtraLight to ExtraBold');
  await expect(all).toBeChecked();
  await all.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  await chooser(page).getByRole('button', { name: 'Use font' }).click();
  // React's development build takes seconds to draw all the settings anew on a busy machine.
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 20_000 });
  await expect(fontField(page)).toHaveValue('Oxanium');
  await expect.poll(() => faces(page, 'Oxanium')).toEqual(['200 800']);
  await showFonts(page);
  await expect(rows(page).nth(1)).toContainText('1 use');

  await press(page, 'Control+z');
  await expect(rows(page)).toHaveCount(1);
  await expect(fontField(page)).toHaveValue('Segoe UI');
  await press(page, 'Control+Shift+z');
  await expect(rows(page)).toHaveCount(2);
  await expect(fontField(page)).toHaveValue('Oxanium');

  // Chosen for another text, it is not added again.
  await page.getByRole('tab', { name: 'Items' }).click();
  await treeItem(page, 'TextItem', 'rpm').click();
  await expect(fontField(page)).toHaveValue('Stint');
  await fontField(page).click();
  await page.getByRole('option', { name: 'Add font…' }).click();
  await search(page).fill('oxanium');
  await expect(options(page)).toHaveAccessibleName('Oxanium, Display, in this dashboard');
  await search(page).press('Enter');
  await chooser(page).getByRole('button', { name: 'Use font' }).click();
  await expect(fontField(page)).toHaveValue('Oxanium');
  await showFonts(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText('2 uses');
});

test('a font chosen for two texts is added once and applied to both in one step', async ({
  page,
}, testInfo) => {
  test.slow();
  await treeItem(page, 'TextItem', 'lap').click();
  await treeItem(page, 'TextItem', 'rpm').click({ modifiers: ['ControlOrMeta'] });
  const field = page.getByLabel('Inspected items').getByLabel('Font', { exact: true });
  await expect(field).toHaveAttribute('placeholder', 'Mixed');
  await expect(field).toHaveValue('');
  await field.click();
  await page.getByRole('option', { name: 'Add font…' }).click();
  await expect(search(page)).toBeFocused();
  await search(page).fill('oxanium');
  await expect(options(page)).toHaveCount(1);
  await search(page).press('Enter');
  await expect(page.getByRole('group', { name: 'Weights and italics' })).toBeVisible();
  await chooser(page).getByRole('button', { name: 'Use font' }).click();
  // React's development build takes seconds to draw all the settings anew on a busy machine.
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 20_000 });
  await expect(field).toHaveValue('Oxanium');
  const { names, text } = await download(page, testInfo, 'both.simhubdash');
  expect(names.filter((name) => name.endsWith('.ttf') && name.includes('Oxanium'))).toHaveLength(1);
  expect(text('Fonts.djson').match(/"Font":"Oxanium"/g)).toHaveLength(2);

  await press(page, 'Control+z');
  await expect(field).toHaveAttribute('placeholder', 'Mixed');
  await expect(field).toHaveValue('');
  await showFonts(page);
  await expect(rows(page)).toHaveCount(1);
});

test('weights change in one step, and a font in use asks before it goes', async ({
  page,
}, testInfo) => {
  await showFonts(page);
  await choose(page, 'turret');
  await weight(page, 'Bold').uncheck();
  await add(page);
  await expect(rows(page).nth(1)).toContainText('Regular');

  await act(page, 'Turret Road', 'Weights…');
  const weights = page.getByRole('dialog', { name: 'Weights of Turret Road' });
  await expect(weight(page, 'Regular')).toBeChecked();
  const save = weights.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  // Does nothing in a dialog: else undoing the change of weights would not bring Regular back.
  await weight(page, 'Regular').focus();
  await page.keyboard.press('Control+z');
  await weight(page, 'Regular').uncheck();
  await expect(weights).toContainText('Tick at least one.');
  await expect(save).toBeDisabled();
  await weight(page, 'Bold').check();
  await save.click();
  await expect(weights).toHaveCount(0);
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['700']);
  await press(page, 'Control+z');
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['400']);
  await press(page, 'Control+Shift+z');
  await expect.poll(() => faces(page, 'Turret Road')).toEqual(['700']);

  // Not used: gone without a question, and its licence with it.
  await act(page, 'Turret Road', 'Delete');
  await expect(rows(page)).toHaveCount(1);
  expect((await download(page, testInfo, 'deleted.simhubdash')).names.sort()).toEqual(
    [...bundled].sort(),
  );

  await act(page, 'Stint Ultra Condensed', 'Delete');
  const question = page.getByRole('dialog', { name: 'Delete “Stint Ultra Condensed”?' });
  await expect(question.getByRole('list', { name: 'Uses' }).getByRole('listitem')).toHaveText([
    'Fonts.djson › Main › “rpm” › Font',
    'Panel.djson › Panel screen › “row” › “gap” › Font formula',
  ]);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(rows(page)).toHaveCount(1);
  await act(page, 'Stint Ultra Condensed', 'Delete');
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Items' }).click();
  await treeItem(page, 'TextItem', 'rpm').click();
  // The text keeps the name, and says why it looks different.
  await expect(fontField(page)).toHaveValue('Stint');
  await expect(page.getByLabel('Inspected item')).toContainText('This text has Font "Stint"');
  await press(page, 'Control+z');
  await expect(page.getByLabel('Inspected item')).not.toContainText('This text has Font "Stint"');
});

test('a font Google does not have can only lose weights', async ({ page }) => {
  await showFonts(page);
  await act(page, 'Stint Ultra Condensed', 'Weights…');
  const weights = page.getByRole('dialog', { name: 'Weights of Stint Ultra Condensed' });
  await expect(weights).toContainText('Google Fonts has no “Stint Ultra Condensed”');
  await expect(weights.getByRole('checkbox')).toHaveCount(1);
  await expect(weights.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('the list of 2,000 is searched, filtered and scrolled, and loads what is in view', async ({
  page,
}) => {
  await showFonts(page);
  await page.getByRole('button', { name: 'Add a font' }).click();
  const list = chooser(page).getByRole('listbox', { name: 'Fonts' });
  const loaded = list.locator('[data-sample="loaded"]');
  await expect(chooser(page)).toContainText('2,000 fonts');
  await expect(loaded.first()).toBeVisible();
  await expect(options(page).first()).toContainText('Family 0000 0123456789');
  await expect(options(page).first()).toHaveAttribute('aria-setsize', '2000');
  await expect
    .poll(async () => (await loaded.count()) === (await options(page).count()))
    .toBe(true);
  expect(await options(page).count()).toBeLessThan(12);
  const samples = () => asked.filter((url) => url.endsWith('.woff2'));
  expect(samples()).toHaveLength(await options(page).count());

  // The keys move the active row, which stays in view and is announced.
  const active = async () => {
    const id = await search(page).getAttribute('aria-activedescendant');
    return id === null ? null : page.locator(`[id="${id}"]`).getAttribute('aria-label');
  };
  for (let i = 0; i < 9; i++) await search(page).press('ArrowDown');
  await expect.poll(active).toBe('Family 0009, Equal width');
  await expect(list.getByRole('option', { selected: true })).toBeInViewport({ ratio: 1 });
  await search(page).press('ArrowUp');
  await expect.poll(active).toBe('Family 0008, Serif');

  // Far away at once: nothing in between is fetched.
  const before = samples().length;
  await page.evaluate(
    `document.querySelector('[role="listbox"][aria-label="Fonts"]').scrollTo(0, 60000)`,
  );
  const far = list.getByRole('option', { name: 'Family 1000, Serif' });
  await expect(far.locator('[data-sample="loaded"]')).toBeVisible();
  expect(samples().length - before).toBeLessThan(20);
  expect(samples().some((url) => url.includes('family-0500'))).toBe(false);

  await chooser(page).getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'Display', exact: true }).click();
  await expect(options(page)).toHaveCount(2);
  await expect(chooser(page)).toContainText('2 fonts');
  await search(page).fill('ROAD tur');
  await expect(options(page)).toHaveCount(1);
  await search(page).fill('zzz');
  await expect(chooser(page)).toContainText('No font matches.');
  await search(page).press('Enter');
  await expect(search(page)).toBeVisible();
});

test('without a connection the chooser says so, and all else works', async ({ page }) => {
  await showFonts(page);
  answer = (route) => route.abort('internetdisconnected');
  await page.getByRole('button', { name: 'Add a font' }).click();
  await expect(chooser(page)).toContainText(
    'Google Fonts cannot be reached. Check the connection.',
  );
  // The browser itself logs the failed request.
  errors = errors.filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED'));

  answer = () => null;
  await chooser(page).getByRole('button', { name: 'Try again' }).click();
  await expect(options(page).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await saved(page);

  answer = (route) => route.abort('internetdisconnected');
  asked = [];
  await page.reload();
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  await expect.poll(() => faces(page, 'Stint')).toEqual(['400']);
  expect(asked).toEqual([]);

  // Weights that are there can still go.
  await showFonts(page);
  await act(page, 'Stint Ultra Condensed', 'Weights…');
  await expect(page.getByRole('dialog')).toContainText('cannot be reached');
  await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(1);
  errors = errors.filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED'));
});

test('a file that fails, or a chooser closed meanwhile, adds nothing', async ({ page }) => {
  await showFonts(page);
  await choose(page, 'turret');
  // The second file is a page, as a hotel's Wi-Fi gives.
  answer = (route, url) =>
    url.endsWith('-Bold.ttf')
      ? route.fulfill({
          body: '<img src=x onerror="window.hacked = true">',
          headers: { 'access-control-allow-origin': '*' },
        })
      : null;
  await chooser(page).getByRole('button', { name: 'Add font', exact: true }).click();
  await expect(chooser(page).getByRole('alert')).toContainText(
    '“Bold” could not be added, so nothing was changed. “TurretRoad-Bold.ttf” is not a font',
  );
  expect(asked.some((url) => url.endsWith('-Regular.ttf'))).toBe(true);
  await expect(page.getByText('Turret Road', { exact: true })).toHaveCount(1);

  // Now it hangs, and the chooser is closed.
  let hanging: Route | null = null;
  answer = (route, url) => {
    if (!url.endsWith('-Bold.ttf')) return null;
    hanging = route;
    return Promise.resolve();
  };
  await chooser(page).getByRole('button', { name: 'Add font', exact: true }).click();
  await expect(chooser(page)).toContainText('Downloading file 2 of 2…');
  await expect.poll(() => hanging !== null).toBe(true);
  const failed = page.waitForEvent('requestfailed');
  await chooser(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The browser drops the request.
  expect((await failed).url()).toContain('-Bold.ttf');
  await expect(rows(page)).toHaveCount(1);
  await press(page, 'Control+z');
  await expect(rows(page)).toHaveCount(1);

  // And the same family can be added afterwards.
  answer = () => null;
  await choose(page, 'turret');
  await add(page);
  await expect(rows(page)).toHaveCount(2);
  expect(await page.evaluate('window.hacked')).toBeUndefined();
});

test('a font is added from its own section, which gets the focus back', async ({ page }) => {
  await showFonts(page);
  const plus = page.getByRole('button', { name: 'Add a font' });
  await expect(plus).toHaveAttribute('title', 'Add a font');
  await plus.click();
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(plus).toBeFocused();

  await choose(page, 'turret');
  await add(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(plus).toBeFocused();
});

test('an unedited dashboard exports its fonts as they were', async ({ page }, testInfo) => {
  await showFonts(page);
  const exported = await download(page, testInfo, 'untouched.simhubdash');
  expect(exported.names.sort()).toEqual([...bundled].sort());
  expect(exported.text('Fonts.djson')).not.toContain('Turret');
  expect(asked).toEqual([]);

  // At its narrowest the panel still shows the “+” and the actions.
  const panel = page.getByRole('separator', { name: 'Resize screens and items' });
  await panel.focus();
  for (let step = 0; step < 20; step++) await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('button', { name: 'Add a font' })).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole('button', { name: 'Actions for Stint Ultra Condensed' }),
  ).toBeInViewport({ ratio: 1 });
});
