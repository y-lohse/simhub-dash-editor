import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { corners, expectNoConsoleErrors, keys, open, selected } from './canvas';
import { screenRow, topLevelItems, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

const row = (item: Locator) => item.locator(':scope > [data-item-row]');

async function dragOver(page: Page, item: Locator, target: Locator) {
  const from = await row(item).boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error('Rows not in view');
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  // The browser asks about a drop on the second move over a target.
  await page.mouse.move(to.x + 60, to.y + to.height / 2);
  await page.mouse.move(to.x + 61, to.y + to.height / 2);
}

test('drag an item into a folded group and from there to another screen', async ({ page }) => {
  await open(page, fixture);
  const panel = treeItem(page, 'RectangleItem', 'panel');
  const cluster = treeItem(page, 'GroupItem', 'cluster');
  const moving = screenRow(page, 'Moving');
  await panel.click();
  const rounded = async () => (await corners(page)).map((point) => point.map(Math.round));
  const before = await rounded();
  await dragOver(page, panel, row(cluster));
  await expect(treeItem(page, 'RectangleItem', 'needle')).toBeVisible();
  await page.mouse.up();
  await expect(cluster.getByRole('treeitem', { name: /panel/ })).toBeVisible();
  await expect.poll(rounded).toEqual(before);

  await dragOver(page, panel, moving);
  await page.mouse.up();
  await expect(panel).toHaveCount(0);
  await expect(screenRow(page, 'Race')).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveCount(0);
  await moving.click();
  await expect(panel).toHaveAttribute('aria-selected', 'true');
  await expect(topLevelItems(page).first()).toContainText('panel');
  await expect.poll(rounded).toEqual(before);
});

test('keyboard reordering keeps focus on the moved item and arrows follow the new order', async ({
  page,
}) => {
  await open(page, fixture);
  const front = treeItem(page, 'RectangleItem', 'front');
  const panel = treeItem(page, 'RectangleItem', 'panel');
  await front.click();
  await keys(page, 'BracketLeft');
  await expect(topLevelItems(page).last()).toContainText('front');
  await expect(front).toBeFocused();
  await keys(page, 'ArrowUp');
  await expect(panel).toBeFocused();
  await keys(page, 'F2');
  const name = page.getByRole('textbox', { name: 'Name of panel' });
  await expect(name).toBeFocused();
  await keys(page, 'ArrowDown');
  await expect(name).toBeFocused();
  await keys(page, 'Escape');
  await expect(panel).toBeFocused();
  await keys(page, 'ArrowDown');
  await expect(front).toBeFocused();
});
