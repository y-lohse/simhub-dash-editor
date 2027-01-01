import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import {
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

  const grid = page.getByRole('button', { name: 'Guides from a grid' });
  const dialog = page.getByRole('dialog', { name: 'Guides from a grid' });
  await grid.click();
  await dialog.getByRole('textbox', { name: 'Rows', exact: true }).fill('1');
  await dialog.getByRole('textbox', { name: 'Top margin' }).fill('283');
  await dialog.getByRole('radio', { name: 'Keep and add' }).check();
  await dialog.getByRole('button', { name: 'Create guides' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(horizontal).toBeVisible();
  await expect(vertical).toBeVisible();

  await drag(page, [500, 283], [500, 320]);
  await expect(page.getByRole('button', { name: 'Horizontal guide at 320' })).toBeVisible();
  await keys(page, 'Control+z');
  await expect(horizontal).toBeVisible();

  // Reload during a replacement preview: only the committed guides should come back.
  await grid.click();
  await dialog.getByRole('textbox', { name: 'Columns', exact: true }).fill('2');
  await expect(page.locator('[data-guide][aria-label="Vertical guide at 400"]')).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(vertical).toBeVisible();
  await expect(horizontal).toBeVisible();
  await expect(guides).toHaveCount(3);
  expect(await exported(page, 'Moving.djson')).toBe(before);

  // The box starts at (40, 40); without snapping it would land at (206, 280).
  await press(page, 100, 80);
  await moveTo(page, 266, 320);
  await expect(page.getByTestId('move-position')).toHaveText('Left 203, Top 283');
  await page.mouse.up();
  await expect(selected(page)).toHaveCount(1);
  await vertical.focus();
  await keys(page, 'Delete');
  await expect(vertical).toHaveCount(0);
  await expect(treeItem(page, 'RectangleItem', 'box')).toBeVisible();

  await saved(page);
  await page.reload();
  await expect(horizontal).toBeVisible();
  await expect(guides).toHaveCount(2);
  await expect(vertical).toHaveCount(0);
});
