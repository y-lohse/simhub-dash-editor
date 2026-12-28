import { expect, type Locator, type Page } from '@playwright/test';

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
