import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openProblems, treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const listed = (page: Page) =>
  editor(page).getByRole('list', { name: 'Problems in this formula' }).getByRole('button');
const errorMarks = (page: Page) => formula(page).locator('.cm-formula-error');
const button = (page: Page, name: string) =>
  page.getByLabel('Inspected item').getByRole('button', { name, exact: true });
const warning = (page: Page) => page.getByRole('dialog', { name: 'Export with formula errors?' });

expectNoConsoleErrors();

test('an error is marked, found again from the problems, and warned of on export', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+a');
  await page.keyboard.insertText("'a' +\n  nosuch(1)");
  await expect(errorMarks(page)).toHaveText('nosuch');
  await expect(listed(page)).toHaveText([/^Error, line 2: Unknown function: nosuch/]);

  await editor(page).getByRole('button', { name: 'Close' }).click();
  await treeItem(page, 'RectangleItem', 'box').click();
  await openProblems(page);
  await page
    .getByRole('button', { name: /TextItem "label" › Text: formula error: Unknown function/ })
    .click();
  await expect(formula(page)).toBeFocused();
  // The name is selected, so typing replaces it.
  await page.keyboard.type('abs');
  await expect(formula(page)).toContainText('abs(1)');
  await expect(errorMarks(page)).toHaveCount(0);
  await expect(listed(page)).toHaveCount(0);

  await formula(page).press('Control+a');
  await formula(page).pressSequentially('1 +');
  await expect(listed(page)).toHaveText([/^Error: Something is missing here/]);

  // Stopping at the warning on the way to another dashboard keeps this one.
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  const replace = page.getByRole('dialog', { name: 'Open another dashboard?' });
  await replace.getByRole('button', { name: 'Export and open' }).click();
  await expect(warning(page)).toContainText('1 formula has an error');
  await warning(page).getByRole('button', { name: 'Cancel' }).click();
  await replace.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'Edit formula of text')).toBeVisible();

  // Exported all the same, it is written as it is.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Export .simhubdash…' }).click();
  await warning(page).getByRole('button', { name: 'Export anyway' }).click();
  await download;
});
