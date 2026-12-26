import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  corners,
  exported,
  expectNoConsoleErrors,
  frame,
  keys,
  open as openFolder,
  selected,
} from './canvas';
import { items, toggle, topLevelItems, treeItem } from './editor';

// The fixture is described in select-items.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

const open = (page: Page) => openFolder(page, fixture);
const rectangle = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);
const cluster = (page: Page) => treeItem(page, 'GroupItem', 'cluster');
const inner = (page: Page) => treeItem(page, 'GroupItem', 'inner');
const rows = (page: Page) => treeItem(page, 'Layer', 'rows');
// Not modelled, so the list names its whole type.
const dial = (page: Page) =>
  items(page).getByRole('treeitem', { name: /DialGaugeItem, SimHub.Plugins dial / });
const row = (item: Locator) => item.locator(':scope > [data-item-row]');
const line = (page: Page) => page.getByTestId('drop-line');
const notice = (page: Page) => page.getByRole('region', { name: 'Canvas' }).getByRole('alert');
const screenButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name });
const undo = (page: Page) => keys(page, 'ControlOrMeta+z');

interface Written {
  Name?: string;
  Left?: number;
  Top?: number;
  Childrens?: Written[];
}

/** The items of a screen as the export writes them, back to front. */
async function written(page: Page, screen = 0, file = 'Selection.djson'): Promise<Written[]> {
  const parsed: unknown = JSON.parse((await exported(page, file)).replace(/^\uFEFF/, ''));
  if (!isWritten(parsed)) throw new Error(`No screens in ${file}`);
  return parsed.Screens[screen]?.Items ?? [];
}

function isWritten(value: unknown): value is { Screens: { Items: Written[] }[] } {
  return typeof value === 'object' && value !== null && 'Screens' in value;
}

const names = (list: Written[] | undefined) => list?.map(({ Name }) => Name);
const original = ['panel', 'front', 'cluster', 'rows', 'ghost', 'gauge', 'dial'];

/** The selected outline's corners, without the rounding errors of the matrices. */
const rounded = async (page: Page) =>
  (await corners(page)).map((point) => point.map((value) => Math.round(value)));

/** Picks `item` up and holds it `down` its way down the row of `target`, `right` pixels into it. */
async function dragOver(page: Page, item: Locator, target: Locator, down: number, right = 80) {
  const from = await row(item).boundingBox();
  if (from === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await moveOver(page, target, down, right);
}

async function moveOver(page: Page, target: Locator, down: number, right = 80) {
  const to = await row(target).boundingBox();
  const list = await items(page).boundingBox();
  if (to === null || list === null) throw new Error('Not in view');
  // Twice: the browser asks about a drop on the second event over a target.
  await page.mouse.move(list.x + right, to.y + to.height * down);
  await page.mouse.move(list.x + right + 1, to.y + to.height * down);
}

async function drop(page: Page, item: Locator, target: Locator, down: number, right = 80) {
  await dragOver(page, item, target, down, right);
  await page.mouse.up();
}

test('dragging reorders where the line shows, several keeping their order', async ({ page }) => {
  await open(page);
  // The list is front to back: above "dial" is in front of everything.
  await dragOver(page, rectangle(page, 'panel'), dial(page), 0.2);
  await expect(line(page)).toHaveAttribute('data-index', '7');
  await page.mouse.up();
  await expect(line(page)).toHaveCount(0);
  expect(names(await written(page))).toEqual([...original.slice(1), 'panel']);
  await undo(page);
  expect(names(await written(page))).toEqual(original);

  // In the space under the list: behind everything.
  const list = await items(page).boundingBox();
  const from = await row(rectangle(page, 'front')).boundingBox();
  if (list === null || from === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(list.x + 60, list.y + list.height + 40);
  await page.mouse.move(list.x + 61, list.y + list.height + 40);
  await expect(line(page)).toHaveAttribute('data-index', '0');
  await page.mouse.up();
  expect(names(await written(page))?.slice(0, 2)).toEqual(['front', 'panel']);
  await undo(page);

  // Chosen front first, dropped below "ghost".
  await treeItem(page, 'WidgetItem', 'gauge').click();
  await rectangle(page, 'panel').click({ modifiers: ['ControlOrMeta'] });
  await drop(page, rectangle(page, 'panel'), rectangle(page, 'ghost'), 0.8);
  expect(names(await written(page))).toEqual([
    'front',
    'cluster',
    'rows',
    'panel',
    'gauge',
    'ghost',
    'dial',
  ]);
  await expect(selected(page)).toHaveCount(2);
  await undo(page);
  expect(names(await written(page))).toEqual(original);
  await expect(treeItem(page, 'WidgetItem', 'gauge')).toHaveAttribute('aria-selected', 'true');
  await expect(rectangle(page, 'panel')).toHaveAttribute('aria-selected', 'true');
});

test('a closed container opens under the drag; into it and out of it, items stay in place', async ({
  page,
}) => {
  await open(page);
  await rectangle(page, 'panel').click();
  const before = await rounded(page);

  await dragOver(page, rectangle(page, 'panel'), cluster(page), 0.5);
  await expect(line(page)).toHaveAttribute('data-container', '2');
  await expect(rectangle(page, 'needle')).toBeVisible();
  await moveOver(page, rectangle(page, 'needle'), 0.8);
  await expect(line(page)).toHaveAttribute('data-container', '2');
  await expect(line(page)).toHaveAttribute('data-index', '0');
  await page.mouse.up();

  await expect(cluster(page).getByRole('treeitem', { name: /panel/ })).toBeVisible();
  await expect.poll(() => rounded(page)).toEqual(before);
  await expect(notice(page)).toHaveCount(0);
  const moved = await written(page);
  expect(names(moved)).toEqual(original.slice(1));
  expect(names(moved[1]?.Childrens)).toEqual(['panel', 'needle', 'inner']);

  // Out again, left of the last row's indent: below the group, on the screen.
  await drop(page, rectangle(page, 'panel'), rectangle(page, 'panel'), 0.8, 4);
  await expect(cluster(page).getByRole('treeitem', { name: /panel/ })).toHaveCount(0);
  await expect.poll(() => rounded(page)).toEqual(before);
  expect(names(await written(page))).toEqual([
    'front',
    'panel',
    'cluster',
    'rows',
    'ghost',
    'gauge',
    'dial',
  ]);

  await undo(page);
  await expect(cluster(page).getByRole('treeitem', { name: /panel/ })).toBeVisible();
  await undo(page);
  expect(names(await written(page))).toEqual(original);
  await expect.poll(() => rounded(page)).toEqual(before);
});

test('nothing goes into itself; Esc and a drop in place change nothing', async ({ page }) => {
  await open(page);
  // One step to undo, to show that nothing below adds another.
  await page.getByRole('button', { name: 'Lock dial', exact: true }).click();
  await toggle(cluster(page));

  for (const target of [inner(page), rectangle(page, 'needle'), cluster(page)]) {
    await dragOver(page, cluster(page), target, 0.5);
    await expect(line(page)).toHaveCount(0);
    await page.mouse.up();
  }

  await dragOver(page, rectangle(page, 'panel'), rectangle(page, 'ghost'), 0.2);
  await expect(line(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(line(page)).toHaveCount(0);
  await page.mouse.up();

  await drop(page, rectangle(page, 'panel'), rectangle(page, 'front'), 0.8);
  expect(names(await written(page))).toEqual(original);
  await undo(page);
  await expect(page.getByRole('button', { name: 'Lock dial', exact: true })).toBeVisible();

  // Clicking, renaming and the padlock are left as they were.
  await rectangle(page, 'front').click();
  await rectangle(page, 'front').dblclick();
  await expect(items(page).getByRole('textbox')).toBeFocused();
});

test('a drop on a screen moves the items there, in front, and the shown screen stays', async ({
  page,
}) => {
  await open(page);
  await toggle(cluster(page));
  await rectangle(page, 'needle').click();
  const from = await row(rectangle(page, 'needle')).boundingBox();
  const to = await screenButton(page, 'Moving').boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y + 5);
  await page.mouse.move(to.x + 6, to.y + 5);
  await page.mouse.up();

  await expect(rectangle(page, 'needle')).toHaveCount(0);
  await expect(screenButton(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expect(selected(page)).toHaveCount(0);
  expect(names(await written(page, 1))).toEqual(['mover', 'blinker', 'needle']);

  // It is still selected, where it went.
  await screenButton(page, 'Moving').click();
  await expect(rectangle(page, 'needle')).toHaveAttribute('aria-selected', 'true');
  await screenButton(page, 'Race').click();

  await undo(page);
  await expect(rectangle(page, 'needle')).toHaveAttribute('aria-selected', 'true');
  expect(await written(page, 1)).toHaveLength(2);
});

test('undoing a move in the list after selecting something else selects the moved items', async ({
  page,
}) => {
  await open(page);
  const expectOnlySelected = async (item: Locator, other: Locator) => {
    await expect(item).toHaveAttribute('aria-selected', 'true');
    await expect(other).toHaveAttribute('aria-selected', 'false');
  };

  await rectangle(page, 'panel').click();
  await drop(page, rectangle(page, 'panel'), dial(page), 0.2);
  await rectangle(page, 'front').click();
  await undo(page);
  expect(names(await written(page))).toEqual(original);
  await expectOnlySelected(rectangle(page, 'panel'), rectangle(page, 'front'));

  // To another screen, with something selected there too.
  const from = await row(rectangle(page, 'panel')).boundingBox();
  const to = await screenButton(page, 'Moving').boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y + 5);
  await page.mouse.move(to.x + 6, to.y + 5);
  await page.mouse.up();
  await expect(rectangle(page, 'panel')).toHaveCount(0);
  await screenButton(page, 'Moving').click();
  await rectangle(page, 'mover').click();
  await undo(page);
  // The shown screen stays; the items are selected on theirs.
  await expect(screenButton(page, 'Moving')).toHaveAttribute('aria-pressed', 'true');
  await expect(selected(page)).toHaveCount(0);
  await screenButton(page, 'Race').click();
  await expectOnlySelected(rectangle(page, 'panel'), rectangle(page, 'front'));
});

test('a widget is not moved into its own file', async ({ page }) => {
  await open(page);
  const from = await row(treeItem(page, 'WidgetItem', 'gauge')).boundingBox();
  const to = await screenButton(page, 'High').boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y + 5);
  await page.mouse.move(to.x + 6, to.y + 5);
  await page.mouse.up();
  await expect(notice(page)).toContainText('A widget cannot contain itself');
  expect(names(await written(page))).toEqual(original);
});

test('a formula that keeps a moved item from its place is named', async ({ page }) => {
  await open(page);
  await screenButton(page, 'Moving').click();
  await rectangle(page, 'mover').click();
  const from = await row(rectangle(page, 'mover')).boundingBox();
  const to = await screenButton(page, 'Race').boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y + 5);
  await page.mouse.move(to.x + 6, to.y + 5);
  await page.mouse.up();
  await screenButton(page, 'Race').click();
  await toggle(cluster(page));
  await drop(page, rectangle(page, 'mover'), rectangle(page, 'needle'), 0.2);
  await expect(notice(page)).toContainText('A formula sets Left of “mover”');
});

test('a locked item is reordered but stays in its container', async ({ page }) => {
  await open(page);
  await toggle(cluster(page));
  await page.getByRole('button', { name: 'Lock needle', exact: true }).click();
  await drop(page, rectangle(page, 'needle'), inner(page), 0.1);
  await expect
    .poll(async () => names((await written(page))[2]?.Childrens))
    .toEqual(['inner', 'needle']);

  await drop(page, rectangle(page, 'needle'), rectangle(page, 'panel'), 0.8);
  await expect(notice(page)).toContainText('Locked items cannot be moved out of their container');
  expect(names(await written(page))).toEqual(original);
});

test('the list scrolls when the drag is near its edge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await open(page);
  await toggle(cluster(page));
  await toggle(rows(page));
  const scroller = items(page).locator('xpath=../..');
  const box = await scroller.boundingBox();
  const from = await row(dial(page)).boundingBox();
  if (box === null || from === null) throw new Error('Not in view');
  const top = () =>
    page.evaluate<number>(
      `document.querySelector('[role="tree"]').parentElement.parentElement.scrollTop`,
    );
  expect(await top()).toBe(0);
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  let x = box.x + 60;
  await expect
    .poll(async () => {
      await page.mouse.move(++x, box.y + box.height - 5);
      return top();
    })
    .toBeGreaterThan(30);
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test('the bracket keys reorder, and focus and arrow keys go along', async ({ page }) => {
  await open(page);
  await rectangle(page, 'front').click();
  await keys(page, 'ControlOrMeta+BracketRight');
  expect(names(await written(page))?.slice(0, 3)).toEqual(['panel', 'cluster', 'front']);
  await rectangle(page, 'front').focus();
  await keys(page, 'ControlOrMeta+BracketLeft');
  await expect(rectangle(page, 'front')).toBeFocused();
  await keys(page, 'ArrowDown');
  await expect(rectangle(page, 'panel')).toBeFocused();
  await keys(page, 'ArrowUp', 'BracketRight');
  await expect(rectangle(page, 'front')).toBeFocused();
  expect(names(await written(page))?.at(-1)).toBe('front');

  // At the end nothing happens, and no step is added.
  await keys(page, 'BracketRight', 'ControlOrMeta+BracketRight');
  await undo(page);
  expect(names(await written(page))).toEqual(original);

  // Several, to the back.
  await treeItem(page, 'WidgetItem', 'gauge').click();
  await rectangle(page, 'ghost').click({ modifiers: ['ControlOrMeta'] });
  await keys(page, 'BracketLeft');
  expect(names(await written(page))?.slice(0, 3)).toEqual(['ghost', 'gauge', 'panel']);
  await undo(page);

  // As a French Mac types it: Alt + Shift with another key.
  await rectangle(page, 'panel').click();
  await page.evaluate(
    `window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', altKey: true, shiftKey: true }))`,
  );
  await frame(page);
  expect(names(await written(page))?.at(-1)).toBe('panel');
});

test('the brackets are left to text fields, Preview, drags and menus', async ({ page }) => {
  await open(page);
  await rectangle(page, 'front').click();
  await rectangle(page, 'front').dblclick();
  await keys(page, 'BracketRight', 'Escape');
  await rectangle(page, 'front').click({ button: 'right' });
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await keys(page, 'BracketRight', 'Escape');
  await page.getByRole('button', { name: 'Preview' }).click();
  await keys(page, 'BracketRight');
  await page.getByRole('button', { name: 'Preview' }).click();
  await dragOver(page, rectangle(page, 'front'), rectangle(page, 'ghost'), 0.2);
  await keys(page, 'BracketRight');
  await keys(page, 'Escape');
  await page.mouse.up();
  expect(names(await written(page))).toEqual(original);
});

test('the right-click menu reorders, and disables what would change nothing', async ({ page }) => {
  await open(page);
  const entry = (label: string) => page.getByRole('menuitem', { name: new RegExp(`^${label}`) });
  await dial(page).click({ button: 'right' });
  await expect(entry('Bring to front')).toBeDisabled();
  await expect(entry('Bring forward')).toBeDisabled();
  await entry('Send backward').click();
  expect(names(await written(page))?.slice(-2)).toEqual(['dial', 'gauge']);
  await dial(page).click({ button: 'right' });
  await entry('Send to back').click();
  await expect(topLevelItems(page).last()).toHaveAttribute('aria-selected', 'true');
  expect(names(await written(page))?.[0]).toBe('dial');
});
