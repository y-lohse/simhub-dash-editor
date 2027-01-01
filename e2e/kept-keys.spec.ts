import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoConsoleErrors, keys, open } from './canvas';
import { topLevelItems, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Arranging', import.meta.url));

expectNoConsoleErrors();

test('text fields, menus and dialogs keep their keys from the selected item', async ({ page }) => {
  await open(page, fixture);
  await treeItem(page, 'RectangleItem', 'speed').click();
  await keys(page, 'Control+d');
  const copy = treeItem(page, 'RectangleItem', 'speed 2');
  await expect(copy).toHaveAttribute('aria-selected', 'true');

  const left = page
    .getByLabel('Inspected item')
    .getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('412');
  await keys(page, 'End', 'Backspace');
  await expect(left).toHaveValue('41');
  await keys(page, 'Escape');
  await expect(left).toHaveValue('40');
  await expect(copy).toHaveAttribute('aria-selected', 'true');

  await copy.click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.locator(':focus')).toHaveCount(1);
  await keys(page, 'Delete');
  await expect(copy).toHaveAttribute('aria-selected', 'true');
  await menu.getByRole('menuitem', { name: 'Turn into a widget…' }).click();

  const dialog = page.getByRole('dialog', { name: 'Turn into a widget' });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  // Exercise the dialog guard, not the text field guard.
  await dialog.getByRole('button', { name: 'Cancel' }).focus();
  await keys(page, 'Delete', 'Control+z', 'Escape');
  await expect(dialog).toHaveCount(0);
  await expect(copy).toHaveAttribute('aria-selected', 'true');
  await expect(topLevelItems(page)).toHaveCount(5);
});
