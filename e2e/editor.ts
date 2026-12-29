import { expect, type Locator, type Page } from '@playwright/test';

/** The list of screens. */
export const screenNav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });

/** The name in the row of the dashboard or a widget, which opens it with its settings. */
export const fileRow = (page: Page, name: string): Locator =>
  screenNav(page).getByRole('heading', { level: 3 }).getByRole('button', { name, exact: true });

/** The screens under the row of the file called `name`. */
export const screensOf = (page: Page, name: string): Locator =>
  screenNav(page).getByRole('list', { name: `Screens of ${name}`, exact: true });

/** Picks an entry in the menu of a file's row. */
export async function fileAction(page: Page, name: string, action: string) {
  await screenNav(page)
    .getByRole('button', { name: `Actions for ${name}`, exact: true })
    .click();
  // With its shortcut, if it has one.
  await page.getByRole('menuitem', { name: new RegExp(`^${action}( F2)?$`) }).click();
  // Until it has faded out, the shortcuts are off.
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Waits until all the page shows is saved in the browser. */
export const saved = (page: Page) =>
  expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved');

export const status = (page: Page) => page.getByRole('group', { name: 'Status' });

/** Opens the problem lists from the status line. */
export async function openProblems(page: Page) {
  await status(page)
    .getByRole('button', { name: /problem/, expanded: false })
    .click();
}

export const openTestValues = (page: Page) =>
  page.getByRole('tab', { name: 'Test values' }).click();

export const items = (page: Page) => page.getByRole('tree', { name: 'Items' });

/** The tree's row of the item named `name`, at any depth. */
export const treeItem = (page: Page, type: string, name: string): Locator =>
  items(page).getByRole('treeitem', { name: new RegExp(`^${type} ${name}( has formulas)?`) });

export const topLevelItems = (page: Page) => items(page).locator(':scope > li');

/** Opens or closes a container's children. */
export const toggle = (item: Locator) => item.getByTestId('toggle').first().click();
