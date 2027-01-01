import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { fileName, saved, screenRow, treeItem } from './editor';
import { withoutUserFiles } from './user-files';

// An 800 × 480 screen with the items "title", "speed" and "box"; see properties.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Properties', import.meta.url));
const original = readFileSync(`${fixture}/Properties.djson`, 'utf8');

type Json = Record<string, unknown>;

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'New dashboard' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Create a new dashboard?' });
const dialogField = (page: Page, name: string) =>
  dialog(page).getByRole('textbox', { name, exact: true });
const settings = (page: Page) => page.getByRole('region', { name: 'Dashboard settings' });
const setting = (page: Page, name: string) =>
  settings(page).getByRole('textbox', { name, exact: true });
const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to SimHub' });
const size = (page: Page) => page.getByRole('group', { name: 'Status' });

async function newFromMenu(page: Page) {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'New dashboard…' }).click();
  await expect(dialogField(page, 'Name')).toBeFocused();
}

async function fill(page: Page, name: string, width: string, height: string) {
  await dialogField(page, 'Name').fill(name);
  await dialogField(page, 'Width').fill(width);
  await dialogField(page, 'Height').fill(height);
}

async function create(page: Page, name: string, width = '800', height = '480') {
  await page
    .getByRole('region', { name: 'Open a dashboard' })
    .getByRole('button', { name: 'New dashboard…' })
    .click();
  await expect(dialogField(page, 'Name')).toBeFocused();
  await fill(page, name, width, height);
  await dialogField(page, 'Height').press('Enter');
  await expect(title(page)).toHaveText(name);
}

/** Writes a setting the way a user does, and leaves the field. */
async function set(page: Page, name: string, value: string) {
  await setting(page, name).fill(value);
  await setting(page, name).blur();
}

const undo = (page: Page) => page.keyboard.press('Control+z');

function parse(text: string): Json {
  const value: unknown = JSON.parse(text);
  if (!isObject(value)) throw new Error('Not an object');
  return value;
}
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The exported package's entries, as text. */
async function exported(page: Page, click = () => exportButton(page).click()) {
  const download = page.waitForEvent('download');
  await click();
  const files = unzipSync(readFileSync(await (await download).path()));
  return new Map(Object.entries(files).map(([path, bytes]) => [path, strFromU8(bytes)]));
}

function entry(files: Map<string, string>, path: string): string {
  const text = files.get(path);
  if (text === undefined) throw new Error(`No ${path} among ${[...files.keys()].join(', ')}`);
  return text;
}

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await withoutUserFiles(page);
  await page.goto('/');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('the dialog refuses what Windows would, and Esc leaves it', async ({ page }) => {
  await page.getByRole('button', { name: 'New dashboard…' }).click();
  await expect(dialogField(page, 'Name')).toBeFocused();
  await dialogField(page, 'Name').press('Enter');
  await expect(dialog(page)).toContainText('Enter a name.');
  await expect(dialog(page).getByText('A whole number from 1 to 8192')).toHaveCount(2);

  await fill(page, 'a/b', '0', '1.5');
  await expect(dialog(page)).toContainText('A name cannot contain');
  await dialogField(page, 'Name').fill('CON');
  await expect(dialog(page)).toContainText('Windows keeps the name "CON" for itself.');
  await dialogField(page, 'Name').fill('dash.');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(dialog(page)).toContainText('A name cannot end with a dot or a space.');

  await dialogField(page, 'Name').press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Open a dashboard' })).toBeVisible();

  // It starts empty again.
  await page.getByRole('button', { name: 'New dashboard…' }).click();
  await expect(dialogField(page, 'Name')).toHaveValue('');
});

test('a new dashboard: create, reload, change its settings, export, undo', async ({ page }) => {
  test.slow();
  await create(page, 'Écran d’été');
  await expect(screenRow(page, 'Main')).toBeVisible();
  await expect(size(page)).toContainText('800 × 480');
  await fileName(page, 'Écran d’été').click();
  await expect(setting(page, 'Name')).toHaveValue('Écran d’été');
  await expect(setting(page, 'Background')).toHaveValue('#FF000000');
  await saved(page);

  await page.reload();
  await expect(title(page)).toHaveText('Écran d’été');
  await fileName(page, 'Écran d’été').click();
  await expect(setting(page, 'Width')).toHaveValue('800');
  const untouched = await exported(page);
  expect([...untouched.keys()]).toEqual([
    'Écran d’été\\Écran d’été.djson',
    'Écran d’été\\Écran d’été.djson.metadata',
    'Écran d’été\\Écran d’été.djson.png',
    'Écran d’été\\Écran d’été.djson.00.png',
  ]);

  await set(page, 'Width', '1024');
  await set(page, 'Height', '600');
  await expect(size(page)).toContainText('1024 × 600');
  await setting(page, 'Name').fill('Race: no');
  await expect(settings(page)).toContainText('A name cannot contain');
  // Leaving the field drops what was refused.
  await setting(page, 'Name').blur();
  await expect(setting(page, 'Name')).toHaveValue('Écran d’été');
  await expect(title(page)).toHaveText('Écran d’été');
  await set(page, 'Name', 'Race');
  await set(page, 'Author', 'Me');
  await set(page, 'Description', 'For racing');
  await set(page, 'Background', '#ff102030');
  await expect(title(page)).toHaveText('Race');

  const files = await exported(page);
  // Renaming changes no folder or file name.
  expect([...files.keys()]).toEqual([...untouched.keys()]);
  const djson = parse(entry(files, 'Écran d’été\\Écran d’été.djson'));
  const metadata = parse(entry(files, 'Écran d’été\\Écran d’été.djson.metadata'));
  const changed = {
    Title: 'Race',
    Author: 'Me',
    Description: 'For racing',
    Width: 1024,
    Height: 600,
  };
  expect(metadata).toMatchObject(changed);
  expect(djson).toMatchObject({
    BaseWidth: 1024,
    BaseHeight: 600,
    BackgroundColor: '#FF102030',
    Metadata: changed,
  });
  expect(djson['Id']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);

  // One field, one step.
  await undo(page);
  await expect(setting(page, 'Background')).toHaveValue('#FF000000');
  await expect(setting(page, 'Description')).toHaveValue('For racing');
  for (let step = 0; step < 5; step++) await undo(page);
  await expect(setting(page, 'Width')).toHaveValue('800');
  await expect(setting(page, 'Name')).toHaveValue('Écran d’été');
  expect(await exported(page)).toEqual(untouched);
});

test('changing the size leaves the items where they are', async ({ page }) => {
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(size(page)).toContainText('800 × 480');
  await saved(page);
  await page.reload();
  await fileName(page, 'Properties').click();
  const untouched = await exported(page);
  expect(parse(entry(untouched, 'Properties\\Properties.djson'))).toEqual(parse(original));
  const drawn = async () => (await canvas(page).boundingBox())?.width ?? 0;
  await expect.poll(drawn).toBeGreaterThan(300);
  const ratio = async () => {
    const box = await canvas(page).boundingBox();
    return box === null ? 0 : Math.round((box.width / box.height) * 10) / 10;
  };
  await expect.poll(ratio).toBe(1.7);

  await set(page, 'Width', '400');

  // The canvas and its fit follow.
  await expect.poll(ratio).toBe(0.8);
  const files = await exported(page);
  const djson = parse(entry(files, 'Properties\\Properties.djson'));
  expect(djson['BaseWidth']).toBe(400);
  expect(djson['Screens']).toEqual(parse(original)['Screens']);

  await undo(page);
  await expect(setting(page, 'Width')).toHaveValue('800');
  expect(await exported(page)).toEqual(untouched);
});

test('Esc restores a setting and leaves no undo step', async ({ page }) => {
  await create(page, 'Dash');
  await fileName(page, 'Dash').click();
  await set(page, 'Author', 'Me');
  await setting(page, 'Width').fill('300');
  await setting(page, 'Width').press('Enter');
  await expect(size(page)).toContainText('300 × 480');
  await setting(page, 'Width').press('Escape');
  await expect(setting(page, 'Width')).toHaveValue('800');
  await expect(size(page)).toContainText('800 × 480');
  await setting(page, 'Width').blur();

  await undo(page);
  await expect(setting(page, 'Author')).toHaveValue('');
});

test('an item selection replaces the dashboard settings', async ({ page }) => {
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await fileName(page, 'Properties').click();
  await expect(settings(page)).toBeVisible();

  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(page.getByLabel('Inspected item')).toBeVisible();
  await expect(settings(page)).toHaveCount(0);

  // Nothing selected: the settings of the shown screen.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Screen settings' })).toBeVisible();
  await expect(settings(page)).toHaveCount(0);
});

test('creating over changes that were not exported asks first', async ({ page }) => {
  test.slow();
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  // A formula with an error, so that exporting warns.
  await treeItem(page, 'RectangleItem', 'box').click();
  const panel = page.getByLabel('Inspected item');
  await panel.getByRole('button', { name: 'Add formula to background', exact: true }).click();
  const formula = page.getByRole('textbox', { name: /formula/i });
  await formula.pressSequentially('1 +');
  await expect(
    panel.getByRole('button', { name: 'Edit formula of background', exact: true }),
  ).toBeVisible();

  await newFromMenu(page);
  await fill(page, 'Next', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await expect(question(page)).toContainText('creating a new one loses them');
  await question(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(title(page)).toHaveText('Properties');

  await newFromMenu(page);
  await fill(page, 'Next', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await question(page).getByRole('button', { name: 'Export and create' }).click();
  const warning = page.getByRole('dialog', { name: 'Export with formula errors?' });
  await warning.getByRole('button', { name: 'Cancel' }).click();
  await expect(question(page)).toBeVisible();
  await expect(title(page)).toHaveText('Properties');

  await question(page).getByRole('button', { name: 'Export and create' }).click();
  const files = await exported(page, () =>
    warning.getByRole('button', { name: 'Export anyway' }).click(),
  );
  expect(entry(files, 'Properties\\Properties.djson')).toContain('1 +"},"Mode":2');
  await expect(title(page)).toHaveText('Next');

  // The new one is not exported yet, even untouched.
  await newFromMenu(page);
  await fill(page, 'Third', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await question(page).getByRole('button', { name: 'Create without exporting' }).click();
  await expect(title(page)).toHaveText('Third');

  // Once exported, it is replaced without a question.
  await exported(page);
  await newFromMenu(page);
  await fill(page, 'Fourth', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await expect(title(page)).toHaveText('Fourth');
  await expect(question(page)).toHaveCount(0);
});

test('the canvas shortcuts stay quiet while the dialog is open', async ({ page }) => {
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await fileName(page, 'Properties').click();
  await set(page, 'Author', 'Me');
  await treeItem(page, 'RectangleItem', 'box').click();
  const zoom = () => size(page).textContent();
  await expect.poll(zoom).toContain('%');
  const before = await zoom();
  await newFromMenu(page);
  // On a button, where no text field keeps the keys.
  const cancel = dialog(page).getByRole('button', { name: 'Cancel' });
  await cancel.focus();

  for (const key of ['Delete', 'ArrowRight', 's', 'Control+z', 'Control+Equal', 'Control+d']) {
    await page.keyboard.press(key);
  }

  await cancel.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  expect(await zoom()).toBe(before);
  const files = await exported(page);
  const djson = parse(entry(files, 'Properties\\Properties.djson'));
  expect(djson['Screens']).toEqual(parse(original)['Screens']);
  expect(djson['Metadata']).toMatchObject({ Author: 'Me' });
});
