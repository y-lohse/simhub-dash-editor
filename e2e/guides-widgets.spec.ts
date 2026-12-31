import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, keys } from './canvas';
import { fileAction, fileName, fileRow, saved, treeItem } from './editor';

// Dial.djson is shown by "left" and by "right"; see widget-canvas.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

expectNoConsoleErrors();
test.slow();

const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const guide = (page: Page) => page.getByRole('button', { name: 'Vertical guide at 22' });

test('a widget keeps its guides when renamed or brought back; a duplicate has its own', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 30_000 });
  await fileName(page, 'Dial').click();
  await expect(page.getByRole('navigation', { name: 'Opened widget' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a vertical guide' }).focus();
  await keys(page, 'Enter');
  const field = page.getByRole('textbox', { name: 'Left of the guide' });
  await expect(field).toBeFocused();
  await field.fill('22');
  await keys(page, 'Enter');
  await expect(guide(page)).toBeFocused();

  await fileAction(page, 'Dial', 'Rename');
  const name = nav(page).getByRole('textbox');
  await expect(name).toBeFocused();
  await name.fill('Clock');
  await keys(page, 'Enter');
  await expect(fileRow(page, 'Clock')).toBeVisible();
  await expect(guide(page)).toBeVisible();
  await saved(page);
  await page.reload();
  await fileName(page, 'Clock').click();
  await expect(guide(page)).toBeVisible();

  await fileAction(page, 'Clock', 'Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(fileRow(page, 'Clock')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(guide(page)).toHaveCount(0);
  await keys(page, 'Control+z');
  // Undo opens the widget again.
  await expect(fileRow(page, 'Clock')).toBeVisible();
  await expect(guide(page)).toBeVisible();

  await fileAction(page, 'Clock', 'Duplicate');
  await expect(fileRow(page, 'Clock 2')).toBeVisible();
  await expect(guide(page)).toBeVisible();
  await guide(page).focus();
  await keys(page, 'Delete');
  await expect(guide(page)).toHaveCount(0);
  await fileName(page, 'Clock').click();
  await expect(guide(page)).toBeVisible();
  // The copy with its guides is one step.
  await keys(page, 'Control+z');
  await keys(page, 'Control+z');
  await expect(fileRow(page, 'Clock 2')).toHaveCount(0);
});
