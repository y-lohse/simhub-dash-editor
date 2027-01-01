import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { click, exported, expectNoConsoleErrors, itemIn, open, selected } from './canvas';
import { items, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

test('select and rename an item, then lock it so canvas clicks go through it', async ({ page }) => {
  await open(page, fixture);
  const panel = treeItem(page, 'RectangleItem', 'panel');
  await panel.click();
  const left = page
    .getByLabel('Inspected item')
    .getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('125');
  await left.press('Enter');
  await expect(left).toHaveValue('125');

  const front = treeItem(page, 'RectangleItem', 'front');
  await front.click();
  await expect(selected(page)).toHaveAttribute('data-path', '1');
  await front.press('F2');
  const name = items(page).getByRole('textbox');
  await name.fill('frame');
  await name.press('Enter');
  const frame = treeItem(page, 'RectangleItem', 'frame');
  await expect(frame).toBeFocused();
  await expect(frame).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Lock frame', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unlock frame' })).toBeVisible();
  await click(page, 200, 130);
  await expect(panel).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveAttribute('data-path', '0');

  // A row that did not redraw must still edit the latest dashboard.
  const written = await exported(page, 'Selection.djson');
  expect(itemIn(written, 'panel')['Left']).toBe(125);
  expect(itemIn(written, 'frame')['IsFreezed']).toBe(true);
});
