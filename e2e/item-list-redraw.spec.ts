// The list draws again only the rows an edit changes, and the rows that stay still act on the
// present items.
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { exported, expectNoConsoleErrors, itemIn, open as openFolder } from './canvas';
import { items, toggle, topLevelItems, treeItem } from './editor';

// The fixture is described in select-items.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

const rectangle = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);
const cluster = (page: Page) => treeItem(page, 'GroupItem', 'cluster');
const left = (page: Page) =>
  page.getByLabel('Inspected item').getByRole('textbox', { name: 'Left', exact: true });
const written = async (page: Page) => exported(page, 'Selection.djson');

async function setLeft(page: Page, value: string) {
  await left(page).fill(value);
  await left(page).press('Enter');
  await expect(left(page)).toHaveValue(value);
}

// React keeps on an element the props it last drew it with, a new object each time it draws it.
const remember = (page: Page) =>
  page.evaluate(`
    window.drawnRows = new Map([...document.querySelectorAll('[data-item-row]')].map((row) =>
      [row, row[Object.keys(row).find((key) => key.startsWith('__reactProps$'))]]));
  `);
const drawnAgain = (page: Page) =>
  page.evaluate<string[]>(`
    [...document.querySelectorAll('[data-item-row]')].filter((row) => {
      const props = row[Object.keys(row).find((key) => key.startsWith('__reactProps$'))];
      return props === undefined || window.drawnRows.get(row) !== props;
    }).map((row) => row.getAttribute('data-value'))
  `);

test('an edit draws again only the rows it changes', async ({ page }) => {
  await openFolder(page, fixture);
  await toggle(cluster(page));
  await rectangle(page, 'panel').click();
  await expect(left(page)).toBeVisible();

  await remember(page);
  await setLeft(page, '123');
  expect(await drawnAgain(page)).toEqual([]);

  await remember(page);
  await rectangle(page, 'front').click();
  await expect(rectangle(page, 'front')).toHaveAttribute('aria-selected', 'true');
  await expect(rectangle(page, 'front')).toBeFocused();
  expect((await drawnAgain(page)).sort()).toEqual(['0', '1']);

  await remember(page);
  await page.getByRole('button', { name: 'Lock cluster', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unlock cluster' })).toBeVisible();
  // The group and what it holds, which shows the lock.
  expect((await drawnAgain(page)).sort()).toEqual(['2', '2.0', '2.1']);
});

test('rows that were not drawn again select, lock, rename and drag the present items', async ({
  page,
}) => {
  await openFolder(page, fixture);
  await rectangle(page, 'panel').click();
  await setLeft(page, '123');

  await cluster(page).click({ modifiers: ['ControlOrMeta'] });
  await expect(items(page).locator('[aria-selected="true"]')).toHaveCount(2);
  await expect(rectangle(page, 'panel')).toHaveAttribute('aria-selected', 'true');
  // The menu of a selected row leaves the selection as it is.
  await cluster(page).locator(':scope > [data-item-row]').click({ button: 'right' });
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(items(page).locator('[aria-selected="true"]')).toHaveCount(2);

  await rectangle(page, 'panel').click();
  await setLeft(page, '124');
  await treeItem(page, 'Layer', 'rows').click({ modifiers: ['Shift'] });
  await expect(items(page).locator('[aria-selected="true"]')).toHaveCount(4);

  await rectangle(page, 'panel').click();
  await setLeft(page, '125');
  await page.getByRole('button', { name: 'Lock front', exact: true }).click();
  await rectangle(page, 'front').press('F2');
  const name = page.getByRole('textbox', { name: 'Name of front' });
  await name.fill('middle');
  await name.press('Enter');
  await expect(rectangle(page, 'middle')).toBeFocused();

  // The rows of "cluster" and "rows" have not been drawn again since the edits.
  const row = (type: string, name: string) =>
    treeItem(page, type, name).locator(':scope > [data-item-row]');
  const list = await items(page).boundingBox();
  const to = await row('GroupItem', 'cluster').boundingBox();
  if (list === null || to === null) throw new Error('Not in view');
  await row('Layer', 'rows').hover();
  await page.mouse.down();
  // Below "cluster", which is behind "rows"; twice, as a drop is asked about on the second event.
  await page.mouse.move(list.x + 80, to.y + to.height * 0.8);
  await page.mouse.move(list.x + 81, to.y + to.height * 0.8);
  await expect(page.getByTestId('drop-line')).toBeVisible();
  await page.mouse.up();
  await expect(topLevelItems(page).nth(3)).toContainText('cluster');

  const djson = await written(page);
  expect(itemIn(djson, 'panel')['Left']).toBe(125);
  expect(itemIn(djson, 'middle')['IsFreezed']).toBe(true);
  expect(djson.indexOf('"rows"')).toBeLessThan(djson.indexOf('"cluster"'));
});
