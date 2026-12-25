import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, keys } from './canvas';
import { treeItem } from './editor';

// Dial.djson is shown by "left" and by "right"; see widget-canvas.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

expectNoConsoleErrors();
test.slow();

const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const guide = (page: Page) => page.getByRole('button', { name: 'Vertical guide at 22' });
const heading = (page: Page, file: string) =>
  nav(page).getByRole('button', { name: file, exact: true });

async function action(page: Page, file: string, name: string) {
  await nav(page)
    .getByRole('button', { name: `Actions for ${file}` })
    .click();
  await page.getByRole('menuitem', { name }).click();
  // Until it has faded out, the shortcuts are off.
  await expect(page.getByRole('menu')).toHaveCount(0);
}

test('a widget keeps its guides when renamed or brought back; a duplicate has its own', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 30_000 });
  await heading(page, 'Dial.djson').click();
  await expect(page.getByRole('navigation', { name: 'Opened widget' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a vertical guide' }).focus();
  await keys(page, 'Enter');
  const field = page.getByRole('textbox', { name: 'Left of the guide' });
  await expect(field).toBeFocused();
  await field.fill('22');
  await keys(page, 'Enter');
  await expect(guide(page)).toBeFocused();

  await action(page, 'Dial.djson', 'Rename');
  const name = nav(page).getByRole('textbox');
  await expect(name).toBeFocused();
  await name.fill('Clock');
  await keys(page, 'Enter');
  await expect(heading(page, 'Clock.djson')).toBeVisible();
  await expect(guide(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Saved in this browser');
  await page.reload();
  await heading(page, 'Clock.djson').click();
  await expect(guide(page)).toBeVisible();

  await action(page, 'Clock.djson', 'Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(heading(page, 'Clock.djson')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(guide(page)).toHaveCount(0);
  await keys(page, 'Control+z');
  // Undo opens the widget again.
  await expect(heading(page, 'Clock.djson')).toBeVisible();
  await expect(guide(page)).toBeVisible();

  await action(page, 'Clock.djson', 'Duplicate');
  await expect(heading(page, 'Clock 2.djson')).toBeVisible();
  await expect(guide(page)).toBeVisible();
  await guide(page).focus();
  await keys(page, 'Delete');
  await expect(guide(page)).toHaveCount(0);
  await heading(page, 'Clock.djson').click();
  await expect(guide(page)).toBeVisible();
  // The copy with its guides is one step.
  await keys(page, 'Control+z');
  await keys(page, 'Control+z');
  await expect(heading(page, 'Clock 2.djson')).toHaveCount(0);
});
