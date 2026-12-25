import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  click,
  drag,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  open,
  selected,
} from './canvas';
import { toggle, treeItem } from './editor';

// A chart, a radar with formulas, a map with a text for its Left, and a layer of a map and a
// rectangle.
const fixture = fileURLToPath(new URL('./fixtures/Unsupported', import.meta.url));

expectNoConsoleErrors();
// Each test exports several times.
test.slow();

const panel = (page: Page) => page.getByLabel('Inspected item');
const handles = (page: Page) => page.getByTestId('resize-handle');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const visible = (page: Page) => panel(page).getByRole('switch', { name: 'Visible' });
const text = (page: Page) => exported(page, 'Unsupported.djson');
const row = (page: Page, type: string, name: string) =>
  treeItem(page, `unsupported: \\S*${type}, SimHub.Plugins`, name);
const boxOf = async (page: Page, name: string) => {
  const item = itemIn(await text(page), name);
  return [item['Left'], item['Top'], item['Width'], item['Height']];
};

/** Saves a picture of the editor for the pull request, when a folder for it is given. */
async function picture(page: Page, name: string) {
  const folder = process.env['SCREENSHOTS'];
  if (folder !== undefined) await page.screenshot({ path: `${folder}/${name}.png` });
}

test('a chart is moved, resized, hidden and locked, and each is undone', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  await click(page, 140, 100);
  await expect(selected(page)).toHaveAttribute('data-path', '0');
  await expect(handles(page)).toHaveCount(8);
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('ChartItem');
  await expect(panel(page)).toContainText('The editor does not support the type ChartItem yet.');
  await expect(panel(page).getByRole('textbox')).toHaveCount(5);
  await expect(panel(page).getByRole('switch')).toHaveCount(1);
  await picture(page, 'chart');

  // Snapping would move it off the round distance.
  await keys(page, 'ArrowRight', 'ArrowDown');
  await expect(field(page, 'Left')).toHaveValue('41');
  const moved = before.replace('"Left":40,"Top":40', '"Left":41,"Top":41');
  expect(await text(page)).toBe(moved);

  await keys(page, 'Control+Alt+Shift+ArrowRight');
  await expect(field(page, 'Width')).toHaveValue('210');
  const resized = moved.replace('"Width":200', '"Width":210');
  expect(await text(page)).toBe(resized);

  // The file has no Visible: as on any item, the switch first adds it, then turns it off.
  await visible(page).press('Space');
  await expect(visible(page)).toBeChecked();
  await visible(page).press('Space');
  await expect(visible(page)).not.toBeChecked();
  const hidden = resized.replace('"Note":null', '"Note":null,"Visible":false');
  expect(await text(page)).toBe(hidden);

  await page.getByRole('button', { name: 'Lock chart', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unlock chart', exact: true })).toBeVisible();
  expect(await text(page)).toBe(
    hidden.replace('"Visible":false', '"Visible":false,"IsFreezed":true'),
  );
  await expect(handles(page)).toHaveCount(0);

  // The lock, two presses of the switch, the resize, and the two arrows, which may be one run.
  for (let step = 0; step < 6; step++) await keys(page, 'Control+z');
  await expect(field(page, 'Left')).toHaveValue('40');
  expect(await text(page)).toBe(before);
});

test('a handle and a drag change the box; a locked chart is not picked', async ({ page }) => {
  await open(page, fixture);
  await click(page, 140, 100);
  const corner = page.locator('[data-testid="resize-handle"][data-handle="se"]');
  const from = await corner.boundingBox();
  if (from === null) throw new Error('No handle');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 40, { steps: 5 });
  await page.mouse.up();
  const [left, top, width, height] = await boxOf(page, 'chart');
  expect([left, top]).toEqual([40, 40]);
  expect(Number(width)).toBeGreaterThan(220);
  expect(Number(height)).toBeGreaterThan(130);

  await drag(page, [140, 100], [200, 220]);
  const [movedLeft, movedTop] = await boxOf(page, 'chart');
  expect(Number(movedLeft)).toBeGreaterThan(80);
  expect(Number(movedTop)).toBeGreaterThan(140);

  await page.getByRole('button', { name: 'Lock chart', exact: true }).click();
  await click(page, 760, 460);
  await expect(selected(page)).toHaveCount(0);
  await page.mouse.click(...(await at(page, 200, 220)));
  await expect(selected(page)).toHaveCount(0);
});

test('a formula, also one the editor cannot read, holds its setting in live mode', async ({
  page,
}) => {
  await open(page, fixture);
  await row(page, 'RadarItem', 'radar').click();
  await expect(panel(page).getByRole('group', { name: 'Left' })).toContainText('420');
  await expect(panel(page).getByRole('group', { name: 'Visible' })).toContainText('unknown');
  await expect(field(page, 'Left')).toHaveCount(0);
  await expect(visible(page)).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: /formula/i })).toHaveCount(0);
  // Only what needs no Left.
  await expect(handles(page)).toHaveCount(5);
  await picture(page, 'formulas');

  await keys(page, 's');
  await expect(handles(page)).toHaveCount(8);
  await expect(panel(page)).toContainText('Has a formula, shown in live mode.');
  await field(page, 'Left').fill('410');
  await field(page, 'Left').press('Enter');
  await visible(page).press('Space');
  await expect(visible(page)).not.toBeChecked();
  const radar = itemIn(await text(page), 'radar');
  expect([radar['Left'], radar['Visible']]).toEqual([410, false]);
  expect(radar['Bindings']).toEqual({
    Left: { Formula: { Expression: '420' }, Mode: 2 },
    Visible: { Mode: 9 },
  });
});

test('without a readable position it is only hidden and locked', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  await row(page, 'MapItem', 'lost').click();
  await expect(panel(page)).toContainText(
    'The file gives no Left and Top numbers, so it cannot be moved or resized.',
  );
  await expect(panel(page)).toContainText('The file has "600", which cannot be used.');
  for (const name of ['Left', 'Top', 'Width', 'Height']) {
    await expect(field(page, name)).toBeDisabled();
  }
  await expect(handles(page)).toHaveCount(0);
  await picture(page, 'unreadable');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await keys(page, 'ArrowRight', 'Control+Alt+ArrowRight');
  expect(await text(page)).toBe(before);

  // Grouped and pasted, it is written as it was.
  await page.getByRole('button', { name: 'Group', exact: true }).click();
  await expect.poll(async () => (await text(page)).includes('.GroupItem, ')).toBe(true);
  expect(itemIn(await text(page), 'lost')).toEqual(itemIn(before, 'lost'));
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);
  await row(page, 'MapItem', 'lost').click();
  await keys(page, 'Control+c', 'Control+v');
  await expect.poll(async () => (await text(page)).includes('"Name":"lost 2"')).toBe(true);
  expect(itemIn(await text(page), 'lost 2')).toEqual({
    ...itemIn(before, 'lost'),
    Name: 'lost 2',
  });
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);
  await row(page, 'MapItem', 'lost').click();

  await visible(page).press('Space');
  await page.getByRole('button', { name: 'Lock lost', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unlock lost', exact: true })).toBeVisible();
  expect(await text(page)).toBe(
    before.replace('"Height":100,"Visible":true', '"Height":100,"Visible":false,"IsFreezed":true'),
  );
});

test('a layer and a selection with such items move and resize in one step', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  // On the canvas: in the list the arrow keys are the list's own.
  await click(page, 100, 330);
  await expect(selected(page)).toHaveAttribute('data-path', '3');
  await keys(page, 'Shift+ArrowRight');
  await expect.poll(async () => (await boxOf(page, 'map'))[0]).toBe(50);
  expect(await text(page)).toBe(
    before
      .replace('"Left":40,"Top":280', '"Left":50,"Top":280')
      .replace('"Left":240', '"Left":250'),
  );
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);

  await expect(handles(page)).toHaveCount(8);
  await keys(page, 'Control+Alt+Shift+ArrowDown');
  await expect.poll(async () => Number((await boxOf(page, 'map'))[3])).toBeGreaterThan(100);
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);

  await page.keyboard.down('Alt');
  await drag(page, [140, 100], [140, 220]);
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await text(page)).includes('"Name":"chart 2"')).toBe(true);
  const dragged = itemIn(await text(page), 'chart 2');
  expect(dragged['Series']).toEqual(itemIn(before, 'chart')['Series']);
  expect(dragged['Top']).not.toBe(40);
  expect(itemIn(await text(page), 'chart')).toEqual(itemIn(before, 'chart'));
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);

  await toggle(treeItem(page, 'Layer', 'pair'));
  await row(page, 'MapItem', 'map').click();
  await treeItem(page, 'RectangleItem', 'plate').click({ modifiers: ['Shift'] });
  await expect(selected(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Align top' }).click();
  await expect.poll(async () => (await boxOf(page, 'plate'))[1]).toBe(280);
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);

  await row(page, 'MapItem', 'map').click();
  await keys(page, 'Control+d');
  await expect.poll(async () => (await text(page)).includes('"Name":"map 2"')).toBe(true);
  const copy = itemIn(await text(page), 'map 2');
  expect([copy['Width'], copy['Height'], copy['Sid']]).toEqual([160, 100, 2]);
  await keys(page, 'Control+z');
  expect(await text(page)).toBe(before);
});
