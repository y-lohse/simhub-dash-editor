import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  canvas,
  click,
  corners,
  drag,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  moveTo,
  open,
  press,
  selected,
} from './canvas';
import { items, status, topLevelItems, treeItem } from './editor';

// An 800 × 480 screen with, each holding one rectangle "in …": "padded" (40–340 × 40–220, padding
// 20), "stack" (40–240 × 260–460, stacking down, its rectangle 40 high), "turned" (500–700 ×
// 200–300, rotated 90°), "layer" (its rectangle at 400–460 × 40–100), "button" (300–500 × 320–440)
// and the locked "safe".
const fixture = fileURLToPath(new URL('./fixtures/Adding', import.meta.url));

expectNoConsoleErrors();
test.slow();
test.use({ viewport: { width: 1600, height: 1000 } });

const bar = (page: Page) => page.getByRole('group', { name: 'Add an item' });
const tool = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const layer = (page: Page) => page.getByTestId('add-layer');
const field = (page: Page) => page.getByRole('textbox', { name: 'Text on the canvas' });
/** For drawings whose exact corners are asserted, clear of every line. */
const snapOff = (page: Page) =>
  status(page).getByRole('switch', { name: 'Snap' }).click({ force: true });
const undo = (page: Page) => page.keyboard.press('Control+z');
const redo = (page: Page) => page.keyboard.press('Control+Shift+z');

async function pick(page: Page, name: string) {
  await tool(page, name).click();
  await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect(layer(page)).toBeVisible();
}

const boxOf = async (page: Page, name: string, file = 'Adding.djson') => {
  const item = itemIn(await exported(page, file), name);
  return [item['Left'], item['Top'], item['Width'], item['Height']];
};

/** The names of the items directly in the container named `name`. */
async function childrenOf(page: Page, name: string): Promise<unknown[]> {
  const children: unknown = itemIn(await exported(page, 'Adding.djson'), name)['Childrens'];
  if (!Array.isArray(children)) throw new Error(`${name} holds nothing`);
  return children.map((child: unknown): unknown =>
    typeof child === 'object' && child !== null ? Reflect.get(child, 'Name') : child,
  );
}

async function enter(page: Page, x: number, y: number) {
  await page.mouse.dblclick(...(await at(page, x, y)));
  await expect(selected(page)).toHaveCount(1);
}

test('each type is added by a click on a new dashboard, one undo step each', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Open a dashboard' })
    .getByRole('button', { name: 'New dashboard…' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'New dashboard' });
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Fresh');
  await dialog.getByRole('textbox', { name: 'Width', exact: true }).fill('800');
  await dialog.getByRole('textbox', { name: 'Height', exact: true }).fill('480');
  await dialog.getByRole('textbox', { name: 'Height', exact: true }).press('Enter');
  await expect(canvas(page)).toBeVisible();
  await expect(topLevelItems(page)).toHaveCount(0);

  const added = [
    ['Text', 'TextItem', 120, 60, [20, 25, 200, 70]],
    ['Rectangle', 'RectangleItem', 380, 60, [280, 10, 200, 100]],
    ['Ellipse', 'EllipseItem', 640, 60, [590, 10, 100, 100]],
    ['Image', 'ImageItem', 120, 210, [70, 160, 100, 100]],
    ['Gradient', 'GradientItem', 380, 210, [280, 160, 200, 100]],
    ['Linear gauge', 'LinearGaugeItem', 620, 210, [470, 190, 300, 40]],
    ['Arc gauge', 'ArcGaugeItem', 120, 370, [45, 295, 150, 150]],
    ['Button', 'ButtonItem', 380, 340, [280, 300, 200, 80]],
    ['Widget', 'WidgetItem', 620, 340, [520, 290, 200, 100]],
  ] as const;
  for (const [index, [label, type, x, y]] of added.entries()) {
    await pick(page, label);
    await click(page, x, y);
    await expect(layer(page)).toHaveCount(0);
    await expect(tool(page, label)).toHaveAttribute('aria-pressed', 'false');
    await expect(treeItem(page, type, `${label} 1`)).toHaveAttribute('aria-selected', 'true');
    await expect(topLevelItems(page)).toHaveCount(index + 1);
    await expect(selected(page)).toHaveCount(1);
    // What opens on it: typing, or the list of what to show.
    if (label === 'Text') {
      await expect(field(page)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(field(page)).toHaveCount(0);
    }
    if (label === 'Image') {
      await expect(
        page.getByRole('option', { name: 'This dashboard has no images' }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('input[aria-label="Image"]')).not.toBeFocused();
      await expect(page.getByTestId('image-placeholder')).toHaveCount(1);
    }
    if (label === 'Widget') {
      const list = page.getByRole('combobox', { name: 'Widget file' });
      await expect(list).toBeFocused();
      await expect(list.locator('option', { hasText: 'no widget files' })).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(list).not.toBeFocused();
    }
  }
  for (const [label, , , , box] of added) {
    expect(await boxOf(page, `${label} 1`, 'Fresh.djson'), label).toEqual(box);
  }

  // Undo takes them away one by one, the text with its adding.
  for (let left = added.length - 1; left >= 0; left--) {
    await undo(page);
    await expect(topLevelItems(page)).toHaveCount(left);
  }
  await redo(page);
  await expect(treeItem(page, 'TextItem', 'Text 1')).toBeVisible();
});

test('the text typed first is one undo step with the adding', async ({ page }) => {
  await open(page, fixture);
  await keys(page, 't');
  await expect(tool(page, 'Text')).toHaveAttribute('aria-pressed', 'true');
  await drag(page, [360, 120], [560, 200]);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('Text');
  // In a field the letters are typed, and pick nothing.
  await page.keyboard.type('Speed tro');
  await expect(field(page)).toHaveValue('Speed tro');
  await expect(layer(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  expect(itemIn(await exported(page, 'Adding.djson'), 'Text 1')).toMatchObject({
    Text: 'Speed tro',
    Left: 360,
    Top: 120,
    Width: 200,
    Height: 80,
  });

  await undo(page);
  await expect(topLevelItems(page)).toHaveCount(6);
  await redo(page);
  await expect(topLevelItems(page)).toHaveCount(7);
  expect(itemIn(await exported(page, 'Adding.djson'), 'Text 1')['Text']).toBe('Speed tro');

  // Emptied, the item stays. The next one takes the next number.
  await pick(page, 'Text');
  await click(page, 700, 60);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  expect(itemIn(await exported(page, 'Adding.djson'), 'Text 2')['Text']).toBe('');
});

test('a drag draws in any direction, Shift a square, a small movement is a click', async ({
  page,
}) => {
  await open(page, fixture);
  await snapOff(page);
  await keys(page, 'r');
  await press(page, 600, 150);
  await moveTo(page, 520, 120);
  await expect(page.getByTestId('drawn-item')).toBeVisible();
  await page.mouse.up();
  expect(await boxOf(page, 'Rectangle 1')).toEqual([520, 120, 80, 30]);

  await keys(page, 'o');
  await press(page, 700, 100);
  await moveTo(page, 760, 120);
  await page.keyboard.down('Shift');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect(await boxOf(page, 'Ellipse 1')).toEqual([700, 100, 60, 60]);

  await keys(page, 'r');
  const [x, y] = await at(page, 600, 420);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y + 2);
  await page.mouse.up();
  expect(await boxOf(page, 'Rectangle 2')).toEqual([500, 370, 200, 100]);
});

test('Esc leaves the tool, and during a drag leaves nothing', async ({ page }) => {
  await open(page, fixture);
  await treeItem(page, 'GroupItem', 'padded').click();
  await keys(page, 'r');
  await expect(layer(page)).toHaveCSS('cursor', 'crosshair');
  // Nothing is highlighted under the pointer.
  await page.mouse.move(...(await at(page, 600, 250)));
  await expect(page.getByTestId('hover-outline')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(layer(page)).toHaveCount(0);
  // The selection is left alone.
  await expect(selected(page)).toHaveCount(1);

  await pick(page, 'Rectangle');
  await tool(page, 'Rectangle').click();
  await expect(layer(page)).toHaveCount(0);

  await keys(page, 'r');
  await press(page, 500, 100);
  await moveTo(page, 600, 150);
  await expect(page.getByTestId('drawn-item')).toBeVisible();
  // Neither undo, delete nor the mode acts during the drag.
  await keys(page, 'Delete', 's', 'Escape');
  await expect(layer(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(topLevelItems(page)).toHaveCount(6);
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
});

test('drawing snaps, and not while Cmd or Ctrl is held', async ({ page }) => {
  await open(page, fixture);
  const lines = page.getByTestId('snap-line');
  await keys(page, 'r');
  // Clear of every line.
  await press(page, 525, 115);
  // 3 px short of the right edge of "turned" (650) and of its bottom (350).
  await moveTo(page, 647, 347);
  await expect(lines).toHaveCount(2);
  await page.keyboard.down('Control');
  await expect(lines).toHaveCount(0);
  await page.keyboard.up('Control');
  await expect(lines).toHaveCount(2);
  await page.mouse.up();
  await expect(lines).toHaveCount(0);
  expect(await boxOf(page, 'Rectangle 1')).toEqual([525, 115, 125, 235]);
});

test('inside a container the user is in, in its coordinates', async ({ page }) => {
  await open(page, fixture);

  await enter(page, 60, 60);
  await keys(page, 'r');
  await drag(page, [100, 100], [180, 160]);
  expect(await childrenOf(page, 'padded')).toEqual(['in padded', 'Rectangle 1']);
  expect(await boxOf(page, 'Rectangle 1')).toEqual([60, 60, 80, 60]);

  // In a stack it takes its place under what is there, wherever it was drawn.
  await click(page, 780, 20);
  await enter(page, 60, 270);
  await keys(page, 'r');
  await drag(page, [60, 380], [160, 410]);
  expect(await childrenOf(page, 'stack')).toEqual(['in stack', 'Rectangle 2']);
  // The stack sets its Top; across, it stays where it was drawn.
  const [left, top] = await at(page, 60, 300);
  const area = await page.getByTestId('selection-layer').boundingBox();
  const [corner] = await corners(page);
  // Within a few pixels; the slot it was not drawn in is 48 CSS pixels high.
  expect(corner?.[0]).toBeCloseTo(left - (area?.x ?? 0), -1);
  expect(corner?.[1]).toBeCloseTo(top - (area?.y ?? 0), -1);

  // "turned" is drawn at 550–650 × 150–350, its x axis pointing down.
  await click(page, 780, 20);
  await enter(page, 630, 170);
  await keys(page, 'r');
  await drag(page, [610, 210], [580, 250]);
  expect(await childrenOf(page, 'turned')).toEqual(['in turned', 'Rectangle 3']);
  expect(await boxOf(page, 'Rectangle 3')).toEqual([60, 40, 40, 30]);

  await click(page, 780, 20);
  await enter(page, 430, 70);
  await keys(page, 'r');
  await drag(page, [480, 40], [540, 80]);
  expect(await childrenOf(page, 'layer')).toEqual(['in layer', 'Rectangle 4']);
  expect(await boxOf(page, 'Rectangle 4')).toEqual([480, 40, 60, 40]);

  await click(page, 780, 20);
  await enter(page, 320, 340);
  await keys(page, 'r');
  await drag(page, [360, 360], [440, 420]);
  expect(await childrenOf(page, 'button')).toEqual(['in button', 'Rectangle 5']);
  expect(await boxOf(page, 'Rectangle 5')).toEqual([60, 40, 80, 60]);
});

test('a locked container gets nothing: the item goes outside it', async ({ page }) => {
  await open(page, fixture);
  await items(page).getByRole('treeitem', { name: /safe/ }).getByTestId('toggle').first().click();
  await treeItem(page, 'RectangleItem', 'in safe').click();
  await snapOff(page);
  await keys(page, 'r');
  await drag(page, [640, 360], [700, 400]);
  await expect(page.getByRole('alert')).toContainText('“safe” is locked');
  await expect(topLevelItems(page)).toHaveCount(7);
  expect(await childrenOf(page, 'safe')).toEqual(['in safe']);
  expect(await boxOf(page, 'Rectangle 1')).toEqual([640, 360, 60, 40]);
});

test('drawn pixels are dashboard pixels at every zoom, in static mode too', async ({ page }) => {
  await open(page, fixture);
  await page.getByRole('radiogroup', { name: 'Canvas mode' }).getByText('Static').click();
  await snapOff(page);
  const zoom = page.getByLabel('Zoom level');

  for (const [button, name, scale] of [
    ['Zoom to 100%', 'Rectangle 1', 1],
    ['Zoom in', 'Rectangle 2', 1.5],
    ['Zoom out', 'Rectangle 3', 1],
    ['Zoom out', 'Rectangle 4', 2 / 3],
  ] as const) {
    await page.getByRole('button', { name: button }).click();
    await expect(zoom).toHaveText(`${String(Math.round(scale * 100))}%`);
    const area = await page.getByTestId('selection-layer').boundingBox();
    if (area === null) throw new Error('Not laid out');
    const [x, y] = [area.x + area.width / 2, area.y + area.height / 2];
    await keys(page, 'r');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 100, y + 60, { steps: 5 });
    await page.mouse.up();
    const [, , width, height] = await boxOf(page, name);
    // Each corner is rounded to a whole pixel on its own.
    expect(Number.isInteger(width) && Number.isInteger(height), name).toBe(true);
    expect(Math.abs(Number(width) - 100 / scale), name).toBeLessThanOrEqual(1);
    expect(Math.abs(Number(height) - 60 / scale), name).toBeLessThanOrEqual(1);
  }
});

test('the bar is hidden in Preview, and fits a small window with the formula editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, fixture);
  await treeItem(page, 'GroupItem', 'padded').click();
  await page.getByRole('button', { name: /formula.*Left|Left.*formula/i }).click();
  await expect(page.getByRole('region', { name: /formula/i }).first()).toBeVisible();
  const area = await page.getByRole('region', { name: 'Canvas' }).boundingBox();
  const box = await bar(page).boundingBox();
  const line = await status(page).boundingBox();
  if (area === null || box === null || line === null) throw new Error('Not laid out');
  expect(box.y).toBeGreaterThanOrEqual(area.y);
  expect(box.x).toBeGreaterThanOrEqual(area.x);
  expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
  expect(box.y + box.height).toBeLessThanOrEqual(line.y);

  // By keyboard, once the formula editor has loaded and taken the focus.
  await expect(page.getByRole('textbox', { name: 'Formula text' })).toBeFocused();
  await tool(page, 'Gradient').focus();
  await page.keyboard.press('Enter');
  await expect(tool(page, 'Gradient')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(layer(page)).toHaveCount(0);
  await page.locator('body').press('r');
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeVisible();
  await expect(layer(page)).toHaveCount(0);
});
