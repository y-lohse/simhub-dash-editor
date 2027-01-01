import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported } from './canvas';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const code = (page: Page) => editor(page).getByRole('textbox', { name: 'Format code' });
const value = (page: Page) => editor(page).getByLabel('Value', { exact: true });

expectNoConsoleErrors();

test('a format code writes a speed, and is one undo step', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
  await page.getByRole('button', { name: 'Add formula to text', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+a');
  await formula(page).pressSequentially('[SpeedKmh]');
  await editor(page)
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .fill('84');

  await code(page).pressSequentially('0.0');
  await expect(value(page)).toHaveText('"84.0"');
  expect(await exported(page, '.djson')).toContain('"FormatString":"0.0"');

  // One step for all that was typed, and the formula stays.
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expect(code(page)).toHaveValue('');
  await expect(value(page)).toHaveCount(0);
  await expect(formula(page)).toHaveText('[SpeedKmh]');
});
