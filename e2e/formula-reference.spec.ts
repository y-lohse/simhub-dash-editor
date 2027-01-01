import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const tab = (page: Page, name: string) => editor(page).getByRole('tab', { name });

expectNoConsoleErrors();

test('a function is found in the reference, inserted and filled in', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
  await page.getByRole('button', { name: 'Add formula to text', exact: true }).click();
  await expect(result(page)).toHaveText('"hello"');

  await tab(page, 'Reference').click();
  await editor(page).getByRole('textbox', { name: 'Search the reference' }).fill('lap');
  await editor(page)
    .getByRole('list', { name: 'Search results' })
    .getByText('driversectorbestlap', { exact: true })
    .click();
  await expect(editor(page).getByRole('article', { name: 'driversectorbestlap' })).toBeVisible();
  await formula(page).press('Control+a');
  await editor(page).getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await expect(formula(page)).toHaveText('driversectorbestlap(position, sector, includePrevious)');

  // Each placeholder is selected in turn, so typing replaces it.
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  await page.keyboard.type('1');
  await page.keyboard.press('Tab');
  await page.keyboard.type('false');
  await expect(formula(page)).toHaveText('driversectorbestlap(2, 1, false)');
  await tab(page, 'Result now').click();
  await expect(result(page)).not.toHaveText('"hello"');
});
