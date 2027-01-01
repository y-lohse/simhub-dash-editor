import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoConsoleErrors, keys, open, selected } from './canvas';
import { items, screenRow, toggle, topLevelItems, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

test('cut to another screen, copy and delete items, then undo deleting everything', async ({
  page,
}) => {
  await open(page, fixture);
  const rows = treeItem(page, 'Layer', 'rows');
  const front = treeItem(page, 'RectangleItem', 'front');
  await toggle(rows);
  await page.getByRole('button', { name: 'Lock row', exact: true }).click();
  await rows.click({ position: { x: 60, y: 8 } });
  await keys(page, 'Delete');
  await expect(page.getByRole('region', { name: 'Canvas' }).getByRole('alert')).toContainText(
    'cannot be cut or deleted',
  );
  await front.click({ modifiers: ['ControlOrMeta'] });
  await expect(selected(page)).toHaveCount(2);
  await keys(page, 'Control+x');
  await expect(front).toHaveCount(0);
  await expect(rows).toBeVisible();

  await screenRow(page, 'Moving').click();
  await expect(topLevelItems(page)).toHaveCount(2);
  await keys(page, 'Control+v');
  await expect(topLevelItems(page)).toHaveCount(3);
  await expect(front).toHaveAttribute('aria-selected', 'true');
  const inspector = page.getByLabel('Inspected item');
  const left = inspector.getByRole('textbox', { name: 'Left', exact: true });
  await expect(left).toHaveValue('160');
  await expect(inspector.getByRole('textbox', { name: 'Top', exact: true })).toHaveValue('100');

  // Leave the screen row, which has its own arrow and Delete keys.
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+c', 'ArrowRight');
  await expect(left).toHaveValue('161');
  await keys(page, 'Delete');
  await expect(front).toHaveCount(0);
  await keys(page, 'Control+v');
  await expect(front).toHaveAttribute('aria-selected', 'true');
  await expect(left).toHaveValue('160');

  await keys(page, 'Control+a', 'Delete');
  await expect(items(page)).toHaveCount(0);
  await expect(selected(page)).toHaveCount(0);
  await expect(inspector).toHaveCount(0);
  await keys(page, 'Control+z');
  await expect(topLevelItems(page)).toHaveCount(3);
  await expect(front).toHaveAttribute('aria-selected', 'true');
  await expect(treeItem(page, 'RectangleItem', 'mover')).toHaveAttribute('aria-selected', 'true');
  await expect(treeItem(page, 'RectangleItem', 'blinker')).toHaveAttribute('aria-selected', 'true');
});
