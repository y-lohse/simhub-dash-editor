import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
// The list is outside the editor, so that no panel cuts it off.
const list = (page: Page) => page.getByRole('listbox');
const activeName = (page: Page) =>
  list(page).getByRole('option', { selected: true }).locator('.cm-completionLabel');

expectNoConsoleErrors();

test('if([Flag_Yellow], 1, 0) is written using suggestions only', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
  await page.getByRole('button', { name: 'Add formula to text', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await expect(formula(page)).toHaveText('');

  await page.keyboard.type('if');
  await expect(activeName(page)).toHaveText('if');
  await page.keyboard.press('Enter');
  await expect(formula(page)).toHaveText('if(condition, whenTrue, whenFalse)');
  await page.keyboard.type('[flag_y');
  await expect(activeName(page)).toHaveText('Flag_Yellow');
  await page.keyboard.press('Tab');
  await expect(formula(page)).toHaveText('if([Flag_Yellow], whenTrue, whenFalse)');
  await expect(list(page)).toHaveCount(0);
  // With the list closed, Tab goes on to the next placeholder.
  await page.keyboard.press('Tab');
  await page.keyboard.type('1');
  await page.keyboard.press('Tab');
  await page.keyboard.type('0');
  await expect(formula(page)).toHaveText('if([Flag_Yellow], 1, 0)');
  await expect(result(page)).toHaveText('0');
});
