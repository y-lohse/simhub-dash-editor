import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import {
  click,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  moveTo,
  open,
  press,
} from './canvas';
import { treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Adding', import.meta.url));

expectNoConsoleErrors();
test.use({ viewport: { width: 1600, height: 1000 } });

test('add a rectangle by clicking and draw a text item with its first text', async ({ page }) => {
  await open(page, fixture);
  const bar = page.getByRole('group', { name: 'Add an item' });
  await bar.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await click(page, 600, 420);
  const rectangle = treeItem(page, 'RectangleItem', 'Rectangle 1');
  await expect(rectangle).toHaveAttribute('aria-selected', 'true');

  await keys(page, 't');
  await press(page, 360, 120);
  await moveTo(page, 560, 200);
  await expect(page.getByTestId('drawn-item')).toBeVisible();
  // Delete must not reach the previously selected rectangle while drawing.
  await keys(page, 'Delete');
  await page.mouse.up();
  const field = page.getByRole('textbox', { name: 'Text on the canvas' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Speed');
  await keys(page, 'Escape');
  await expect(field).toHaveCount(0);

  const text = treeItem(page, 'TextItem', 'Text 1');
  await expect(text).toBeVisible();
  await keys(page, 'Control+z');
  await expect(text).toHaveCount(0);
  await expect(rectangle).toBeVisible();
  await keys(page, 'Control+Shift+z');
  const written = await exported(page, 'Adding.djson');
  expect(itemIn(written, 'Rectangle 1')).toMatchObject({
    Left: 500,
    Top: 370,
    Width: 200,
    Height: 100,
  });
  expect(itemIn(written, 'Text 1')).toMatchObject({
    Text: 'Speed',
    Left: 360,
    Top: 120,
    Width: 200,
    Height: 80,
  });
});
