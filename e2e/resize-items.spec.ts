import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  click,
  corners,
  expectNoConsoleErrors,
  exported,
  frame,
  itemIn,
  keys,
  moveTo,
  open,
  press,
  selected,
} from './canvas';
import { items, status, toggle, treeItem } from './editor';

// See move-items.spec.ts and select-items.spec.ts.
const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));
const selection = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));
const revision = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);

expectNoConsoleErrors();

const handles = (page: Page) => page.getByTestId('resize-handle');
const handle = (page: Page, name: string) =>
  page.locator(`[data-testid="resize-handle"][data-handle="${name}"]`);
const size = (page: Page) => page.getByTestId('move-position');

async function centreOf(page: Page, name: string): Promise<[number, number]> {
  await frame(page);
  await frame(page);
  const box = await handle(page, name).boundingBox();
  if (box === null) throw new Error(`No handle ${name}`);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

/** Presses the handle `name` and moves it `dx`, `dy` CSS pixels, without releasing. */
async function pull(page: Page, name: string, dx: number, dy: number) {
  const [x, y] = await centreOf(page, name);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
}

async function zoomOf(page: Page): Promise<number> {
  const zoom = await status(page).getByLabel('Zoom level').textContent();
  return Number(zoom?.replace('%', '')) / 100;
}

async function boxOf(page: Page, name: string, file = 'Moving.djson') {
  const item = itemIn(await exported(page, file), name);
  return [item['Left'], item['Top'], item['Width'], item['Height']];
}

const lengths = async (page: Page) => {
  const [a, b, , d] = await corners(page);
  if (!a || !b || !d) throw new Error('No outline');
  return [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - a[0], d[1] - a[1])];
};

test('a handle resizes, shows the size and is one undo step', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  await expect(handles(page)).toHaveCount(8);
  const scale = await zoomOf(page);
  await pull(page, 'se', 40 * scale, 20 * scale);
  await expect(size(page)).toHaveText('Width 160, Height 100');
  await page.mouse.up();
  await expect(size(page)).toHaveCount(0);
  expect(await boxOf(page, 'box')).toEqual([40, 40, 160, 100]);
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
  await keys(page, 'Control+Shift+Z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 160, 100]);
});

test('Shift and Alt act at once, Esc puts back, a click changes nothing', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  const scale = await zoomOf(page);
  await pull(page, 'e', 60 * scale, 0);
  await expect(size(page)).toHaveText('Width 180, Height 80');
  await page.keyboard.down('Shift');
  await expect(size(page)).toHaveText('Width 180, Height 120');
  await page.keyboard.down('Alt');
  await expect(size(page)).toHaveText('Width 240, Height 160');
  await page.keyboard.up('Shift');
  await expect(size(page)).toHaveText('Width 240, Height 80');
  await page.keyboard.up('Alt');
  await expect(size(page)).toHaveText('Width 180, Height 80');
  // Keys wait for the drag to end.
  await keys(page, 'Control+z', 's');
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  await keys(page, 'Escape');
  await expect(size(page)).toHaveCount(0);
  await page.mouse.up();
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);

  await handle(page, 'nw').click();
  await handle(page, 'e').dblclick();
  await expect(selected(page)).toHaveCount(1);
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
  // Nothing of that left a step to undo.
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
});

test('Cmd/Ctrl + Alt + arrows resize, a run of them being one step', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  await keys(page, 'Control+Alt+ArrowRight', 'Control+Alt+ArrowRight', 'Control+Alt+ArrowUp');
  await keys(page, 'Meta+Alt+Shift+ArrowDown');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 122, 89]);
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);

  // Not in a text field, the list or a menu.
  await page.getByLabel('Inspected item').getByRole('textbox', { name: 'Width' }).focus();
  await keys(page, 'Control+Alt+ArrowRight');
  await treeItem(page, 'RectangleItem', 'box').click();
  await keys(page, 'Control+Alt+ArrowRight');
  await page.getByRole('button', { name: 'File' }).click();
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await keys(page, 'Control+Alt+ArrowRight', 'Escape');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
});

test('a formula or a group takes handles away; a tiny item can still be moved', async ({
  page,
}) => {
  await open(page, moving);
  // "bound" has a formula on Left.
  await click(page, 300, 80);
  await expect(handles(page)).toHaveCount(5);
  await keys(page, 's');
  await expect(handles(page)).toHaveCount(8);
  await keys(page, 's');
  // Stacked vertically, "row" cannot change its Top.
  await click(page, 500, 70);
  await page.mouse.dblclick(...(await at(page, 500, 70)));
  await expect(selected(page)).toHaveAttribute('data-path', '2.0');
  await expect(handle(page, 'n')).toHaveCount(0);
  await expect(handle(page, 's')).toHaveCount(1);

  await click(page, 100, 80);
  const scale = await zoomOf(page);
  await pull(page, 'se', -114 * scale, -74 * scale);
  await page.mouse.up();
  expect(await boxOf(page, 'box')).toEqual([40, 40, 6, 6]);
  await expect(handles(page)).toHaveCount(8);
  const [x, y] = await at(page, 43, 43);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50 * scale, y, { steps: 5 });
  await page.mouse.up();
  expect(await boxOf(page, 'box')).toEqual([90, 40, 6, 6]);

  // While B is held the pointer presses buttons only.
  await page.keyboard.down('b');
  await expect(handles(page)).toHaveCount(0);
  await page.keyboard.up('b');
  await expect(handles(page)).toHaveCount(8);
});

test('a turned item in a turned group keeps its opposite corner, zoomed', async ({ page }) => {
  await open(page, selection);
  await treeItem(page, 'GroupItem', 'cluster').click();
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await treeItem(page, 'RectangleItem', 'needle').click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  const scale = await zoomOf(page);
  await expect(handles(page)).toHaveCount(8);
  // Turned by 30° + 20°.
  await expect(handle(page, 'e')).toHaveCSS('cursor', 'nwse-resize');
  const before = await corners(page);
  // Within the whole pixels written.
  const stays = async (index: number) => {
    const after = await corners(page);
    const [was, is] = [before[index], after[index]];
    if (!was || !is) throw new Error('No outline');
    expect(Math.hypot(is[0] - was[0], is[1] - was[1])).toBeLessThan(scale);
  };
  await pull(page, 'se', 30, 90);
  await stays(0);
  expect(await lengths(page)).not.toEqual([100 * scale, 30 * scale]);
  await page.mouse.up();
  await keys(page, 'Control+z');
  await pull(page, 'nw', -41, -13);
  await stays(2);
  await page.mouse.up();
});

test('several items scale within their outline, and a layer its contents', async ({ page }) => {
  await open(page, selection);
  await click(page, 60, 60);
  await page.keyboard.down('Shift');
  await click(page, 270, 180);
  await page.keyboard.up('Shift');
  await expect(selected(page)).toHaveCount(2);
  await expect(page.getByTestId('resize-frame')).toBeVisible();
  // Around "panel" and "front": 40,40 to 280,200.
  const scale = await zoomOf(page);
  await pull(page, 'se', 120 * scale, 80 * scale);
  await expect(size(page)).toHaveText('Width 360, Height 240');
  await page.mouse.up();
  expect(await boxOf(page, 'panel', 'Selection.djson')).toEqual([40, 40, 300, 180]);
  expect(await boxOf(page, 'front', 'Selection.djson')).toEqual([220, 130, 180, 150]);
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'front', 'Selection.djson')).toEqual([160, 100, 120, 100]);

  // Around the layer "rows": 40,300 to 240,330, whatever its copies cover.
  await treeItem(page, 'Layer', 'rows').click({ position: { x: 60, y: 8 } });
  await pull(page, 'e', 200 * scale, 0);
  await page.mouse.up();
  expect(await boxOf(page, 'row', 'Selection.djson')).toEqual([40, 300, 300, 30]);
  expect(await boxOf(page, 'mark', 'Selection.djson')).toEqual([380, 300, 60, 30]);
  // The widget that sizes itself has none, the item of an unsupported type all.
  await click(page, 730, 410);
  await expect(handles(page)).toHaveCount(0);
  await click(page, 360, 410);
  await expect(selected(page)).toHaveAttribute('data-path', '6');
  await expect(handles(page)).toHaveCount(8);
});

test('Revision Endurance: "stint" has horizontal handles in static mode only', async ({ page }) => {
  // The largest dashboard, computed live, and several exports of it.
  test.slow();
  await open(page, revision);
  const original = itemIn(readFileSync(`${revision}/Revision Endurance.djson`, 'utf8'), 'stint');
  await toggle(treeItem(page, 'Layer', 'stints view'));
  await treeItem(page, 'GradientItem', 'stint').click();
  // The file locks the layer it is in.
  await expect(handles(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Unlock stints view', exact: true }).click();

  await expect(handles(page)).toHaveCount(2);
  await expect(handle(page, 'n')).toHaveCount(1);
  await expect(handle(page, 's')).toHaveCount(1);
  await expect(page.getByTestId('position-marker')).toHaveAccessibleName(
    '“stint” keeps its Width when resized: a formula sets it.',
  );

  await keys(page, 's');
  await expect(handles(page)).toHaveCount(8);
  await pull(page, 'e', -100, 0);
  await page.mouse.up();
  const item = itemIn(await exported(page, 'Revision Endurance.djson'), 'stint');
  expect(Number(item['Width'])).toBeLessThan(Number(original['Width']));
  expect(item['Bindings']).toEqual(original['Bindings']);
  expect([item['Left'], item['Top'], item['Height']]).toEqual([
    original['Left'],
    original['Top'],
    original['Height'],
  ]);
  await keys(page, 'Control+z');
  expect(itemIn(await exported(page, 'Revision Endurance.djson'), 'stint')['Width']).toEqual(
    original['Width'],
  );
});

test('a press on a handle first writes what was typed in a field', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  await page.getByLabel('Inspected item').getByRole('textbox', { name: 'Width' }).fill('100');
  const scale = await zoomOf(page);
  await pull(page, 's', 0, 20 * scale);
  await page.mouse.up();
  expect(await boxOf(page, 'box')).toEqual([40, 40, 100, 100]);
});

test('Alt on a handle resizes from the centre and copies nothing', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  const count = await items(page).getByRole('treeitem').count();
  const scale = await zoomOf(page);
  await page.keyboard.down('Alt');
  await pull(page, 'e', 30 * scale, 0);
  await expect(size(page)).toHaveText('Width 180, Height 80');
  // Keys wait for the drag to end.
  await keys(page, 'Delete');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await boxOf(page, 'box')).toEqual([10, 40, 180, 80]);
  await expect(items(page).getByRole('treeitem')).toHaveCount(count);
});

test('the handles hide while the item is moved', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  await press(page, 100, 80);
  await moveTo(page, 140, 80);
  await expect(handles(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(handles(page)).toHaveCount(8);
});
