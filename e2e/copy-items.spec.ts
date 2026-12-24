import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { items, toggle, topLevelItems, treeItem } from './editor';

// The fixture is described in select-items.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const selected = (page: Page) => page.getByTestId('selected-outline');
const notice = (page: Page) => page.getByRole('region', { name: 'Canvas' }).getByRole('alert');
const menu = (page: Page) => page.getByRole('menu');
const entry = (page: Page, label: string) =>
  menu(page).getByRole('menuitem', { name: new RegExp(`^${label}`) });
const rectangle = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);
const screenButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name });

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

const frame = (page: Page) =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');

/** Where a dashboard point of an 800 × 480 screen is on the page, while all of it is in view. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

async function click(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)));
}

async function rightClick(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)), { button: 'right' });
}

async function press(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)));
  await page.mouse.down();
}

async function moveTo(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)), { steps: 5 });
}

const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key);
};
const command = (page: Page, letter: string) => keys(page, `ControlOrMeta+${letter}`);

interface Written {
  Name?: string;
  Left?: number;
  Top?: number;
  IsFreezed?: boolean;
  Childrens?: Written[];
}

/** The items of each screen of the file, as the export writes them. */
async function exported(page: Page, file = 'Selection.djson'): Promise<Written[][]> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((each) => each.endsWith(file));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error(`No ${file} in the export`);
  const parsed: unknown = JSON.parse(strFromU8(bytes).replace(/^\uFEFF/, ''));
  if (!isWritten(parsed)) throw new Error(`No screens in ${file}`);
  return parsed.Screens.map(({ Items }) => Items);
}

function isWritten(value: unknown): value is { Screens: { Items: Written[] }[] } {
  return typeof value === 'object' && value !== null && 'Screens' in value;
}

const names = (list: Written[] | undefined) => list?.map(({ Name }) => Name);
const original = ['panel', 'front', 'cluster', 'rows', 'ghost', 'gauge', 'dial'];

async function expectSelected(page: Page, ...paths: string[]) {
  await expect
    .poll(async () => {
      const outlines = await selected(page).all();
      const found = await Promise.all(outlines.map((each) => each.getAttribute('data-path')));
      return found.sort();
    })
    .toEqual([...paths].sort());
}

async function corners(outline: Locator) {
  return (await outline.getAttribute('points'))
    ?.split(/[ ,]/)
    .map((value) => Math.round(Number(value)));
}

test('Cmd/Ctrl + D puts a selected copy in front of each item, in one undo step', async ({
  page,
}) => {
  await open(page);
  await rectangle(page, 'panel').click();
  await rectangle(page, 'front').click({ modifiers: ['ControlOrMeta'] });
  await page.evaluate(
    `window.addEventListener('keydown', (e) => { if (e.key === 'd') window.kept = e.defaultPrevented; })`,
  );
  await command(page, 'd');
  expect(await page.evaluate('window.kept')).toBe(true);
  await expectSelected(page, '1', '3');
  await expect(topLevelItems(page)).toHaveCount(9);
  expect(names((await exported(page))[0])?.slice(0, 4)).toEqual([
    'panel',
    'panel 2',
    'front',
    'front 2',
  ]);
  await command(page, 'z');
  expect(names((await exported(page))[0])).toEqual(original);
  await expectSelected(page, '0', '1');
});

test('Alt + drag moves a copy and leaves the original, as one undo step', async ({ page }) => {
  await open(page);
  await page.keyboard.down('Alt');
  await press(page, 60, 60);
  await moveTo(page, 80, 80);
  await expectSelected(page, '1');
  // Released during the drag, the original moves; pressed again, a copy does.
  await page.keyboard.up('Alt');
  await expectSelected(page, '0');
  await expect(topLevelItems(page)).toHaveCount(7);
  await page.keyboard.down('Alt');
  await expectSelected(page, '1');
  await moveTo(page, 100, 100);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expectSelected(page, '1');
  const [first, copy] = (await exported(page))[0] ?? [];
  expect([first?.Name, first?.Left, first?.Top]).toEqual(['panel', 40, 40]);
  expect([copy?.Name, copy?.Left, copy?.Top]).toEqual(['panel 2', 80, 80]);
  await command(page, 'z');
  expect(names((await exported(page))[0])).toEqual(original);
  await expectSelected(page, '0');
});

test('Esc and a blocked drag leave no copy', async ({ page }) => {
  await open(page);
  await press(page, 60, 60);
  await page.keyboard.down('Alt');
  await moveTo(page, 100, 100);
  await expect(topLevelItems(page)).toHaveCount(8);
  await keys(page, 'Escape');
  await page.keyboard.up('Alt');
  await page.mouse.up();
  await expect(topLevelItems(page)).toHaveCount(7);
  await expectSelected(page, '0');

  await page.getByRole('button', { name: 'Lock front', exact: true }).click();
  await rectangle(page, 'panel').click();
  await rectangle(page, 'front').click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.down('Alt');
  await press(page, 60, 60);
  await moveTo(page, 100, 100);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(topLevelItems(page)).toHaveCount(7);
  await expectSelected(page, '0', '1');
  // The one step is the lock's.
  await command(page, 'z');
  await expect(page.getByRole('button', { name: 'Lock front', exact: true })).toBeVisible();
  await command(page, 'z');
  await expect(topLevelItems(page)).toHaveCount(7);
});

test('cut and paste on another screen keeps the place and the snapshot', async ({ page }) => {
  await open(page);
  await rectangle(page, 'front').click();
  await command(page, 'x');
  expect(names((await exported(page))[0])).not.toContain('front');
  await expect(selected(page)).toHaveCount(0);

  await screenButton(page, 'Moving').click();
  // The live loop changes the shown screen a frame later.
  await expect(topLevelItems(page)).toHaveCount(2);
  await command(page, 'v');
  await expectSelected(page, '2');
  const pasted = (await exported(page))[1]?.[2];
  expect([pasted?.Name, pasted?.Left, pasted?.Top]).toEqual(['front', 160, 100]);
  await command(page, 'z');
  expect((await exported(page))[1]).toHaveLength(2);
  await command(page, 'z');
  expect(names((await exported(page))[0])).toEqual(original);
  await screenButton(page, 'Race').click();
  await expectSelected(page, '1');

  // What was copied stays as it was when the original changes or goes.
  await command(page, 'c');
  await keys(page, 'ArrowRight', 'Delete');
  await command(page, 'v');
  const again = (await exported(page))[0]?.at(-1);
  expect([again?.Name, again?.Left]).toEqual(['front', 160]);
});

test('paste into a rotated group keeps the place on screen', async ({ page }) => {
  await open(page);
  await rectangle(page, 'panel').click();
  const before = await corners(selected(page));
  await command(page, 'c');
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await rectangle(page, 'needle').click();
  await command(page, 'v');
  await expectSelected(page, '2.2');
  await expect.poll(() => corners(selected(page))).toEqual(before);
  await expect(notice(page)).toHaveCount(0);
});

test('a formula that keeps a pasted item from its place is named', async ({ page }) => {
  await open(page);
  await screenButton(page, 'Moving').click();
  await rectangle(page, 'mover').click();
  await command(page, 'c');
  await screenButton(page, 'Race').click();
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await rectangle(page, 'needle').click();
  await command(page, 'v');
  await expect(notice(page)).toContainText('A formula sets Left of “mover”');
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('delete a layer, then undo; deleting everything leaves nothing selected', async ({ page }) => {
  await open(page);
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await treeItem(page, 'Layer', 'rows').click();
  await keys(page, 'Delete');
  await expect(treeItem(page, 'Layer', 'rows')).toHaveCount(0);
  await expect(selected(page)).toHaveCount(0);
  await command(page, 'z');
  await expectSelected(page, '3');
  expect(names((await exported(page))[0])).toEqual(original);

  // The open containers stay with their items when those before them go.
  await rectangle(page, 'panel').click();
  await keys(page, 'Backspace');
  await expect(rectangle(page, 'needle')).toBeVisible();
  await command(page, 'z');

  await command(page, 'a');
  await keys(page, 'Delete');
  await expect(items(page)).toHaveCount(0);
  await expect(page.getByText('This screen has no items.')).toBeVisible();
  await expect(selected(page)).toHaveCount(0);
  await expect(page.getByLabel('Inspected item')).toHaveCount(0);
  await command(page, 'z');
  await expect(topLevelItems(page)).toHaveCount(7);
  await expect(selected(page)).toHaveCount(7);
});

test('locked items, and containers holding one, are neither deleted nor cut', async ({ page }) => {
  await open(page);
  await toggle(treeItem(page, 'Layer', 'rows'));
  await page.getByRole('button', { name: 'Lock row', exact: true }).click();
  await treeItem(page, 'Layer', 'rows').click({ position: { x: 60, y: 8 } });
  await keys(page, 'Delete');
  await expect(notice(page)).toContainText('cannot be cut or deleted');
  await command(page, 'x');
  await expect(treeItem(page, 'Layer', 'rows')).toBeVisible();

  await treeItem(page, 'Layer', 'rows').click({ button: 'right', position: { x: 60, y: 8 } });
  await expect(entry(page, 'Cut')).toBeDisabled();
  await expect(entry(page, 'Delete')).toBeDisabled();
  await expect(entry(page, 'Paste')).toBeDisabled();
  await expect(menu(page)).toContainText('cannot be cut or deleted');
  await entry(page, 'Duplicate').click();
  const copy = (await exported(page))[0]?.[4];
  expect([copy?.Name, copy?.Childrens?.[0]?.IsFreezed]).toEqual(['rows 2', true]);

  // With something else, that goes and the locked one stays.
  await rectangle(page, 'panel').click();
  await treeItem(page, 'Layer', 'rows')
    .first()
    .click({ modifiers: ['ControlOrMeta'] });
  await keys(page, 'Delete');
  await expect(rectangle(page, 'panel')).toHaveCount(0);
  await expect(notice(page)).toContainText('cannot be cut or deleted');
});

test('the right-click menu selects, acts and stays inside the window', async ({ page }) => {
  await open(page);
  await rightClick(page, 60, 60);
  await expectSelected(page, '0');
  const platform: boolean = await page.evaluate('navigator.userAgent.includes("Mac")');
  await expect(entry(page, 'Cut')).toContainText(platform ? '⌘X' : 'Ctrl+X');
  await expect(entry(page, 'Delete')).toContainText(platform ? '⌫' : 'Del');
  await expect(entry(page, 'Paste')).toBeDisabled();
  // No shortcut acts while it is open.
  await keys(page, 'Delete');
  await entry(page, 'Copy').click();
  await expect(menu(page)).toHaveCount(0);
  await expect(topLevelItems(page)).toHaveCount(7);

  // On a selected item, the selection stays.
  await rectangle(page, 'front').click({ modifiers: ['ControlOrMeta'] });
  await rightClick(page, 60, 60);
  await expectSelected(page, '0', '1');
  await keys(page, 'Escape');

  await rightClick(page, 790, 470);
  await expectSelected(page);
  await expect(entry(page, 'Cut')).toBeDisabled();
  await expect(entry(page, 'Duplicate')).toBeDisabled();
  const box = await menu(page).boundingBox();
  const size = page.viewportSize();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size?.width ?? 0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size?.height ?? 0);
  await entry(page, 'Paste').click();
  await expect(topLevelItems(page)).toHaveCount(8);

  // In the list too; its other menu closes, and a name being edited keeps the browser's.
  await rightClick(page, 60, 60);
  await rectangle(page, 'front').click({ button: 'right' });
  await expect(menu(page)).toHaveCount(1);
  await expectSelected(page, '1');
  await entry(page, 'Delete').click();
  await expect(rectangle(page, 'front')).toHaveCount(0);
  await rectangle(page, 'ghost').dblclick();
  await items(page).getByRole('textbox').click({ button: 'right' });
  await expect(menu(page)).toHaveCount(0);
});

test('a widget is not pasted into its own file', async ({ page }) => {
  await open(page);
  await treeItem(page, 'WidgetItem', 'gauge').click();
  await command(page, 'c');
  await screenButton(page, 'High').click();
  await command(page, 'v');
  await expect(notice(page)).toContainText('A widget cannot contain itself');
  expect((await exported(page, 'Gauge.djson'))[1]).toHaveLength(1);
});

test('what was copied ends when another dashboard is opened', async ({ page }) => {
  await open(page);
  await rectangle(page, 'panel').click();
  await command(page, 'c');
  await open(page);
  await click(page, 790, 470);
  await command(page, 'v');
  await expect(topLevelItems(page)).toHaveCount(7);
  await rightClick(page, 790, 470);
  await expect(entry(page, 'Paste')).toBeDisabled();
});

test('the keys are left to text fields, Preview, dragging and selected text', async ({ page }) => {
  await open(page);
  await rectangle(page, 'panel').click();
  const left = page.getByLabel('Inspected item').getByRole('textbox', { name: 'Left' });
  await left.click();
  await keys(page, 'Backspace', 'Delete');
  await command(page, 'd');
  await keys(page, 'Escape');

  await rectangle(page, 'panel').click();
  await press(page, 60, 60);
  await moveTo(page, 70, 60);
  await keys(page, 'Delete');
  await command(page, 'd');
  await keys(page, 'Escape');
  await page.mouse.up();

  await page.getByRole('button', { name: 'Preview' }).click();
  await keys(page, 'Delete');
  await command(page, 'd');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(topLevelItems(page)).toHaveCount(7);

  // With no item selected, page text is copied as anywhere.
  await click(page, 790, 470);
  await page.evaluate(
    `window.addEventListener('keydown', (e) => { if (e.key === 'c') window.kept = e.defaultPrevented; })`,
  );
  await command(page, 'c');
  expect(await page.evaluate('window.kept')).toBe(false);
});
