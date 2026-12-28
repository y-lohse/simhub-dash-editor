import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { items, openTestValues, toggle, treeItem } from './editor';

// Two screens, "Race" (driving) and "Garage" (idle). On "Race": a layer "back" holding "count",
// which shows a variable counting the frames; "title", which shows activescreenname(); "speed",
// which shows [SpeedKmh]; and "dial", of an unknown type. "count" has an undeclared key and a
// wrongly typed one.
const editing = fileURLToPath(new URL('./fixtures/Editing', import.meta.url));
const regression = fileURLToPath(new URL('../fixtures/regression', import.meta.url));

// Strings, not functions: e2e/ compiles without the DOM types.
const instrument = `
  window.drawn = [];
  const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
    get() { return width.get.call(this); },
    set(value) {
      if (this.getAttribute('aria-label') === 'Screen preview') window.drawn = [];
      width.set.call(this, value);
    },
  });
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
    window.drawn.push(text);
    return fillText.call(this, text, ...args);
  };

  window.resources = { fontLoads: 0, decodes: 0, closes: 0 };
  const load = FontFace.prototype.load;
  FontFace.prototype.load = function () { window.resources.fontLoads++; return load.call(this); };
  const decode = window.createImageBitmap;
  window.createImageBitmap = (...args) => { window.resources.decodes++; return decode(...args); };
  const close = ImageBitmap.prototype.close;
  ImageBitmap.prototype.close = function () { window.resources.closes++; return close.call(this); };

  window.sawLoading = false;
  window.sawUncomputed = false;
  new MutationObserver(() => {
    if (document.querySelector('[aria-label="Canvas"]')?.textContent.includes('Loading')) {
      window.sawLoading = true;
    }
    if (document.querySelector('[aria-label="Inspected item"]')?.textContent.includes('Not computed')) {
      window.sawUncomputed = true;
    }
  }).observe(document, { childList: true, subtree: true, characterData: true });
`;

interface Resources {
  fontLoads: number;
  decodes: number;
  closes: number;
}

const resources = (page: Page) => page.evaluate<Resources>('window.resources');
const fontCount = (page: Page) => page.evaluate<number>('document.fonts.size');
const drawnText = async (page: Page) => (await page.evaluate<string[]>('window.drawn')).join(' | ');
const frames = async (page: Page) => Number(/frames (\d+)/.exec(await drawnText(page))?.[1] ?? NaN);

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const screen = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name, exact: true });
const speed = (page: Page) =>
  page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
const nameField = (page: Page) => page.getByRole('textbox', { name: /^Name of / });

async function openFolder(page: Page, path = editing) {
  await page.getByLabel('Open a dashboard folder').setInputFiles(path);
}

/** Answers the question asked before another dashboard replaces an edited one. */
const discardChanges = (page: Page) =>
  page.getByRole('button', { name: 'Open without exporting' }).click();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(instrument);
  await page.goto('/');
});

test('renaming a screen shows on the canvas while everything else keeps running', async ({
  page,
}) => {
  await openFolder(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await openTestValues(page);
  await speed(page).fill('42');
  await toggle(treeItem(page, 'Layer', 'back'));
  await treeItem(page, 'TextItem', 'count').click();
  await expect.poll(() => frames(page)).toBeGreaterThan(60);
  const counted = await frames(page);
  const loaded = await resources(page);
  await page.evaluate('window.sawLoading = false');

  await screen(page, 'Race').dblclick();
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue('Race');
  await page.keyboard.type('Stint 2');
  await page.keyboard.press('Enter');

  await expect.poll(() => drawnText(page)).toContain('on Stint 2');
  await expect(screen(page, 'Stint 2')).toBeFocused();
  await expect(screen(page, 'Stint 2')).toHaveAttribute('aria-pressed', 'true');
  expect(await frames(page)).toBeGreaterThan(counted);
  expect(await drawnText(page)).toContain('speed 42');
  await expect(speed(page)).toHaveValue('42');
  await expect(treeItem(page, 'TextItem', 'count')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate('window.sawLoading')).toBe(false);
  expect(await resources(page)).toEqual(loaded);
});

test('the game state, the hand-picked screen and Auto stay through a rename', async ({ page }) => {
  await openFolder(page);
  const auto = page.getByRole('switch', { name: 'Auto screen choice' });
  await page.getByRole('group', { name: 'Game state' }).getByText('Idle').click();
  await expect.poll(() => drawnText(page)).toContain('on Garage');
  await screen(page, 'Garage').press('F2');
  await page.keyboard.type('Box');
  await page.keyboard.press('Enter');
  await expect.poll(() => drawnText(page)).toContain('on Box');
  await expect(auto).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Idle' })).toBeChecked();

  await screen(page, 'Race').click();
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await screen(page, 'Box').press('F2');
  await page.keyboard.type('Pits');
  await page.keyboard.press('Enter');
  await expect(screen(page, 'Pits')).toBeVisible();
  await expect(auto).not.toBeChecked();
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
});

test('an edit keeps the zoom, and the keys that zoom do nothing while a name is typed', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await openFolder(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  const level = page.getByLabel('Zoom level');
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(level).toHaveText('150%');
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(0);
  await page.getByRole('region', { name: 'Canvas' }).hover();
  await page.mouse.wheel(30, 20);
  await page.waitForTimeout(100);
  const before = await canvas(page).boundingBox();

  await page.evaluate(`
    window.prevented = [];
    document.addEventListener('keydown', (event) => {
      window.prevented.push(event.defaultPrevented);
    }, true);
  `);
  await screen(page, 'Race').dblclick();
  await page.keyboard.press('Control+0');
  // Control itself, then the 0: only the browser's own zoom is prevented.
  expect(await page.evaluate('window.prevented')).toEqual([false, true]);
  await page.keyboard.type('Stint');
  await page.keyboard.press('Enter');
  await expect.poll(() => drawnText(page)).toContain('on Stint');
  await expect(level).toHaveText('150%');
  expect(await canvas(page).boundingBox()).toEqual(before);
  expect(errors).toEqual([]);
});

/** The files of a fresh export, by path. */
async function exportFiles(page: Page, testInfo: TestInfo, name: string) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const path = testInfo.outputPath(name);
  await (await download).saveAs(path);
  const files = Object.entries(unzipSync(new Uint8Array(readFileSync(path))));
  return { path, files: new Map(files.map(([entry, bytes]) => [entry, strFromU8(bytes, true)])) };
}

test('a renamed item is in the export, and nothing else changed', async ({ page }, testInfo) => {
  await openFolder(page);
  await expect(canvas(page)).toBeVisible();
  const before = await exportFiles(page, testInfo, 'before.simhubdash');

  await toggle(treeItem(page, 'Layer', 'back'));
  await treeItem(page, 'TextItem', 'count').dblclick();
  await expect(page.getByLabel('Inspected item').getByLabel('Result')).toBeVisible();
  await page.evaluate('window.sawUncomputed = false');
  await page.keyboard.type('frame counter');
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'TextItem', 'frame counter')).toBeFocused();
  // The container stays open, the item selected.
  await expect(treeItem(page, 'TextItem', 'frame counter')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByLabel('Inspected item').getByRole('textbox', { name: 'Name' }),
  ).toHaveValue('frame counter');
  // The inspector keeps its results instead of waiting for new ones.
  expect(await page.evaluate('window.sawUncomputed')).toBe(false);
  const after = await exportFiles(page, testInfo, 'after.simhubdash');

  const djson = 'Editing\\Editing.djson';
  const written = before.files.get(djson) ?? '';
  expect(written).toContain('"UndeclaredKey":{"b":1,"a":null}');
  expect(written).toContain('"FontStyle":5');
  // Except for the pictures, which a changed dashboard gets.
  const isPicture = (path: string) => path.startsWith(`${djson}.`) && path.endsWith('.png');
  expect([...after.files.keys()].filter(isPicture)).toHaveLength(3);
  expect([...after.files].filter(([path]) => !isPicture(path))).toEqual(
    [...before.files].map(([path, content]) => [
      path,
      path === djson ? content.replace('"Name":"count"', '"Name":"frame counter"') : content,
    ]),
  );

  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(after.path);
  await toggle(treeItem(page, 'Layer', 'back'));
  await expect(treeItem(page, 'TextItem', 'frame counter')).toBeVisible();
});

test('Esc writes nothing, leaving the field accepts, and only an item may lose its name', async ({
  page,
}) => {
  await openFolder(page);
  await expect(canvas(page)).toBeVisible();
  await page.evaluate(`
    window.outerKeys = 0;
    window.addEventListener('keydown', () => { window.outerKeys++; });
  `);

  await screen(page, 'Garage').dblclick();
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(nameField(page)).toHaveCount(0);
  await expect(screen(page, 'Garage')).toBeFocused();
  expect(await page.evaluate('window.outerKeys')).toBe(0);

  // Refused on Enter with a reason, and not written on leaving either.
  await page.keyboard.press('F2');
  await nameField(page).fill('');
  await page.keyboard.press('Enter');
  await expect(page.getByText('A screen needs a name.')).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  await screen(page, 'Race').click();
  await expect(nameField(page)).toHaveCount(0);
  await expect(screen(page, 'Garage')).toBeVisible();

  await speedItem(page).press('F2');
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(speedItem(page)).toBeFocused();
  await speedItem(page).press('F2');
  await nameField(page).fill('velocity');
  await screen(page, 'Garage').click();
  await screen(page, 'Race').click();
  const velocity = treeItem(page, 'TextItem', 'velocity');
  await expect(velocity).toBeVisible();

  await velocity.press('F2');
  await nameField(page).fill('');
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'TextItem', '\\(unnamed\\)')).toBeVisible();
});

const speedItem = (page: Page) => treeItem(page, 'TextItem', 'speed');

test("the tree's keys do nothing while a name is typed", async ({ page }) => {
  await openFolder(page);
  const back = treeItem(page, 'Layer', 'back');
  await back.dblclick();
  await expect(nameField(page)).toBeFocused();
  // In the tree: Space and → open the layer, ↑ ↓ move to other rows, Enter selects.
  for (const key of ['End', 'Space', 'x', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
    await page.keyboard.press(key);
    await expect(nameField(page)).toBeFocused();
  }
  await page.keyboard.press('End');
  await page.keyboard.press('Space');
  await page.keyboard.press('y');
  await expect(items(page).getByRole('treeitem', { expanded: true })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'Layer', '(x back|back x) y')).toBeVisible();
});

test('opening a dashboard starts everything over, also the same one again', async ({ page }) => {
  await openFolder(page);
  await openTestValues(page);
  await speed(page).fill('42');
  await speedItem(page).dblclick();
  await page.keyboard.type('velocity');
  await page.keyboard.press('Enter');
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();
  await expect.poll(() => frames(page)).toBeGreaterThan(60);
  const counted = await frames(page);
  await page.getByRole('group', { name: 'Game state' }).getByText('Idle').click();
  await screen(page, 'Race').click();

  await openFolder(page);
  await discardChanges(page);
  await expect.poll(() => frames(page)).toBeLessThan(counted);
  await expect(speedItem(page)).toBeVisible();
  await expect(items(page).getByRole('treeitem', { selected: true })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Driving' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Auto screen choice' })).toBeChecked();
  expect(await drawnText(page)).not.toContain('speed 42');
  await openTestValues(page);
  await expect(speed(page)).toHaveValue('0');
});

async function renameScreenTo(page: Page, from: string, to: string) {
  await screen(page, from).press('F2');
  await page.keyboard.type(to);
  await page.keyboard.press('Enter');
  await expect.poll(() => drawnText(page)).toContain(`on ${to}`);
}

test('undo and redo take renames back and forth, on the canvas too', async ({ page }) => {
  await openFolder(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await speedItem(page).click();
  await renameScreenTo(page, 'Race', 'first');
  await renameScreenTo(page, 'first', 'second');

  await page.keyboard.press('Control+z');
  await expect.poll(() => drawnText(page)).toContain('on first');
  await page.keyboard.press('Control+z');
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await expect(screen(page, 'Race')).toBeVisible();
  await page.keyboard.press('Control+Shift+Z');
  await expect.poll(() => drawnText(page)).toContain('on first');
  // The emulated browser says Windows.
  await page.keyboard.press('Control+y');
  await expect.poll(() => drawnText(page)).toContain('on second');
  await expect(speedItem(page)).toHaveAttribute('aria-selected', 'true');
});

test('in a text field and in Preview the shortcut leaves the dashboard alone', async ({ page }) => {
  await openFolder(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await renameScreenTo(page, 'Race', 'first');

  await screen(page, 'first').press('F2');
  // One character: the browser may make several undo steps of a word while the page changes.
  await page.keyboard.type('x');
  await expect(nameField(page)).toHaveValue('x');
  await page.keyboard.press('Control+z');
  // The field undid its own typing.
  await expect(nameField(page)).toHaveValue('first');
  await page.keyboard.press('Escape');
  await expect(screen(page, 'first')).toBeFocused();

  await openTestValues(page);
  await speed(page).fill('42');
  await speed(page).press('Control+z');
  await expect(screen(page, 'first')).toBeVisible();

  await page.getByRole('button', { name: 'Preview' }).click();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(screen(page, 'first')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(screen(page, 'Race')).toBeVisible();
});

test('undo leaves test values, game state, the screen, the zoom and Auto alone', async ({
  page,
}) => {
  await openFolder(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  await renameScreenTo(page, 'Race', 'first');
  await openTestValues(page);
  await speed(page).fill('42');
  await page.getByRole('group', { name: 'Game state' }).getByText('Idle').click();
  await screen(page, 'first').click();
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();

  await page.keyboard.press('Control+z');

  await expect.poll(() => drawnText(page)).toContain('on Race');
  await expect.poll(() => drawnText(page)).toContain('speed 42');
  await expect(speed(page)).toHaveValue('42');
  await expect(page.getByRole('radio', { name: 'Idle' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Auto screen choice' })).not.toBeChecked();
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Zoom level')).toHaveText('100%');
});

test('an edit keeps the decoded images and the fonts; another dashboard releases them', async ({
  page,
}) => {
  await openFolder(page, regression);
  await expect(canvas(page)).toBeVisible();
  await screen(page, 'Images').click();
  await expect(items(page)).toBeVisible();
  const loaded = await resources(page);
  const fonts = await fontCount(page);
  expect(loaded.decodes).toBeGreaterThan(0);
  await page.evaluate('window.sawLoading = false');

  await screen(page, 'Images').press('F2');
  await page.keyboard.type('Pictures');
  await page.keyboard.press('Enter');
  await expect(screen(page, 'Pictures')).toBeVisible();
  await items(page).getByRole('treeitem').first().dblclick();
  await page.keyboard.type('renamed');
  await page.keyboard.press('Enter');
  await expect(items(page).getByText('renamed', { exact: true })).toBeVisible();
  await page.waitForTimeout(200);
  expect(await resources(page)).toEqual(loaded);
  expect(await fontCount(page)).toBe(fonts);
  expect(await page.evaluate('window.sawLoading')).toBe(false);

  await openFolder(page);
  await discardChanges(page);
  await expect.poll(() => drawnText(page)).toContain('on Race');
  // Every bitmap ever decoded is closed, and only the new dashboard's font is left.
  await expect.poll(async () => (await resources(page)).closes).toBe(loaded.decodes);
  await expect.poll(() => fontCount(page)).toBe(1);
});
