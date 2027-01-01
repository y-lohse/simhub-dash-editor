import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { treeItem, writeFormula } from './editor';

// A main screen with the text "shown" (no formula), a widget item "row" passing `Value` to
// Row.djson, and the variables Speed, Held and a JavaScript one.
const fixture = fileURLToPath(new URL('./fixtures/Variables', import.meta.url));

const list = (page: Page) => page.getByRole('region', { name: 'Dashboard variables' });
const rows = (page: Page) => list(page).getByRole('listitem');
const row = (page: Page, name: string) =>
  list(page).getByRole('button', { name: new RegExp(`^${name}( |$)`) });
const value = (page: Page, name: string) => row(page, name).getByTestId('variable-value');
const settings = (page: Page) => page.getByRole('region', { name: 'Variable settings' });
const nameField = (page: Page) => settings(page).getByRole('textbox', { name: 'Name' });
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const inspected = (page: Page) => page.getByLabel('Inspected item');
const tab = (page: Page, name: 'Properties' | 'Variables') =>
  page.getByRole('tab', { name, exact: true }).click();

expectNoConsoleErrors();

test('a variable is added, used, renamed and deleted', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(page.getByRole('tree', { name: 'Items' })).toBeVisible();
  await tab(page, 'Variables');

  await list(page)
    .getByRole('button', { name: /^Add a variable to / })
    .click();
  await expect(nameField(page)).toBeFocused();
  await writeFormula(page, '[variable.Speed] * 2');
  await expect(value(page, 'Variable1')).toHaveText('24');

  await tab(page, 'Properties');
  await treeItem(page, 'TextItem', 'shown').click();
  await inspected(page).getByRole('button', { name: 'Add formula to text', exact: true }).click();
  await writeFormula(page, "'now ' + [variable.Variable1]");
  await expect(result(page)).toHaveText('"now 24"');

  // Renamed, the formula that reads it follows.
  await tab(page, 'Variables');
  await row(page, 'Variable1').click();
  await nameField(page).fill('Double');
  await nameField(page).press('Enter');
  await expect(value(page, 'Double')).toHaveText('24');
  await tab(page, 'Properties');
  await treeItem(page, 'TextItem', 'shown').click();
  await expect(inspected(page).getByRole('textbox', { name: 'Text', exact: true })).toHaveValue(
    'now 24',
  );
  await inspected(page).getByRole('button', { name: 'Edit formula of text', exact: true }).click();
  await expect(editor(page)).toContainText("'now ' + [variable.Double]");

  // Delete is the focused row's, not the selected item's.
  await tab(page, 'Variables');
  await row(page, 'Double').press('Delete');
  await expect(rows(page)).toHaveCount(3);
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expect(value(page, 'Double')).toHaveText('24');
  await expect(treeItem(page, 'TextItem', 'shown')).toBeVisible();
});
