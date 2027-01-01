import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import {
  at,
  drag,
  expectNoConsoleErrors,
  exported,
  keys,
  moveTo,
  open,
  press,
  selected,
} from './canvas';
import { saved, status, treeItem } from './editor';

const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));

expectNoConsoleErrors();
test.use({ viewport: { width: 1600, height: 900 } });

test('snap an item to guides from a ruler and a grid, then delete only the guide', async ({
  page,
}) => {
  await open(page, moving);
  await status(page).getByRole('button', { name: 'Zoom to 100%' }).click();
  await expect(status(page).getByLabel('Zoom level')).toHaveText('100%');
  const before = await exported(page, 'Moving.djson');

  const vertical = page.getByRole('button', { name: 'Vertical guide at 203', exact: true });
  const horizontal = page.getByRole('button', { name: 'Horizontal guide at 283', exact: true });
  const guides = page.getByRole('button', { name: /guide at/ });
  await page.getByRole('button', { name: 'Add a vertical guide' }).hover();
  await page.mouse.down();
  await moveTo(page, 203, 300);
  await page.mouse.up();
  await expect(vertical).toBeVisible();

  const menu = status(page).getByRole('button', { name: 'Guides', exact: true });
  const lock = page.getByRole('menuitemcheckbox', { name: 'Lock guides' });
  const grid = page.getByRole('menuitem', { name: 'Guides from a grid…' });
  await keys(page, 'Shift+r');
  await expect(vertical).toHaveCount(0);
  await menu.click();
  await expect(page.getByRole('menuitemcheckbox', { name: /Show rulers/ })).not.toBeChecked();
  const dialog = page.getByRole('dialog', { name: 'Guides from a grid' });
  await grid.click();
  await dialog.getByRole('textbox', { name: 'Rows', exact: true }).fill('1');
  await dialog.getByRole('textbox', { name: 'Top' }).fill('283');
  await dialog.getByRole('radio', { name: 'Keep and add' }).check();
  await dialog.getByRole('button', { name: 'Create guides' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(menu).toBeFocused();
  await expect(horizontal).toBeVisible();
  await expect(vertical).toBeVisible();

  await drag(page, [500, 283], [500, 320]);
  await expect(page.getByRole('button', { name: 'Horizontal guide at 320' })).toBeVisible();
  await keys(page, 'Control+z');
  await expect(horizontal).toBeVisible();

  await keys(page, 'Shift+r');
  await expect(horizontal).toHaveCount(0);
  await menu.click();
  await lock.click();
  await expect(menu).toBeFocused();
  await menu.click();
  // Reload during a replacement preview: only the committed guides should come back.
  await grid.click();
  await dialog.getByRole('textbox', { name: 'Columns', exact: true }).fill('2');
  await expect(
    page.locator('[data-guide][aria-label="Vertical guide at 400, locked"]'),
  ).toBeVisible();
  await saved(page);
  await page.reload();
  const locked = page.getByRole('img', { name: /guide at .*locked/ });
  await expect(locked).toHaveCount(3);
  await expect(page.getByRole('img', { name: 'Vertical guide at 203, locked' })).toBeVisible();
  await expect(locked.first()).toHaveCSS('pointer-events', 'none');
  await expect(locked.first()).not.toHaveAttribute('tabindex');
  await page.mouse.dblclick(...(await at(page, 203, 300)));
  await expect(page.getByRole('textbox', { name: 'Left of the guide' })).toHaveCount(0);
  expect(await exported(page, 'Moving.djson')).toBe(before);

  const ruler = page.getByRole('button', { name: 'Add a vertical guide' });
  await ruler.press('Enter');
  const field = page.getByRole('textbox', { name: 'Left of the guide' });
  await field.fill('100');
  await field.press('Enter');
  await expect(locked).toHaveCount(4);

  // The press goes through the locked guide at 100.
  // The box starts at (40, 40); without snapping it would land at (206, 280).
  await press(page, 100, 80);
  await moveTo(page, 266, 320);
  await expect(page.getByTestId('move-position')).toHaveText('Left 203, Top 283');
  await page.mouse.up();
  await expect(selected(page)).toHaveCount(1);
  await menu.click();
  await expect(lock).toBeChecked();
  await lock.click();
  await expect(menu).toBeFocused();
  await vertical.focus();
  await keys(page, 'Delete');
  await expect(vertical).toHaveCount(0);
  await expect(treeItem(page, 'RectangleItem', 'box')).toBeVisible();

  await saved(page);
  await page.reload();
  await expect(horizontal).toBeVisible();
  await expect(guides).toHaveCount(3);
  await expect(vertical).toHaveCount(0);
  await menu.click();
  await page.getByRole('menuitemcheckbox', { name: /Show rulers/ }).click();
  await expect(horizontal).toHaveCount(0);
  await menu.click();
  await page.getByRole('menuitem', { name: 'Delete all guides' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await keys(page, 'Shift+r');
  await expect(ruler).toBeVisible();
  await expect(guides).toHaveCount(0);
});
