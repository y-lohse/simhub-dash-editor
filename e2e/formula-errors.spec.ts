import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems, treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const listed = (page: Page) =>
  editor(page).getByRole('list', { name: 'Problems in this formula' }).getByRole('button');
const errorMarks = (page: Page) => formula(page).locator('.cm-formula-error');
const hintMarks = (page: Page) => formula(page).locator('.cm-formula-hint');
const tip = (page: Page) => page.getByRole('tooltip');
const button = (page: Page, name: string) =>
  page.getByLabel('Inspected item').getByRole('button', { name, exact: true });

/** Replaces the formula of "label" by typing `text`. */
async function write(page: Page, text: string) {
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await expect(formula(page)).toHaveText('');
  await page.keyboard.insertText(text);
}

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
});

// The machine running these may be slow.
test.slow();

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('underlines an error, says it once, and takes it away when fixed', async ({ page }) => {
  await write(page, "'🚗é' + round(2)");
  await expect(errorMarks(page)).toHaveText('round');
  await expect(listed(page)).toHaveText(['Error: round takes 2 arguments, not 1. Add 1.']);
  await expect(formula(page)).toHaveAttribute('aria-invalid', 'true');
  // Not said a second time beside the result.
  await expect(editor(page).getByText('round takes 2 arguments')).toHaveCount(1);

  await errorMarks(page).hover();
  await expect(tip(page).filter({ hasText: 'Error:' })).toContainText('Add 1.');
  // The reference's entry of the hovered name shows with it.
  await expect(tip(page).filter({ hasText: 'round(value, decimals)' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('error.png') });

  await formula(page).press('End');
  await formula(page).press('ArrowLeft');
  await formula(page).pressSequentially(', 1');
  await expect(errorMarks(page)).toHaveCount(0);
  await expect(listed(page)).toHaveCount(0);
  await expect(formula(page)).toHaveAttribute('aria-invalid', 'false');
});

test('hints at a mistyped input in a calmer style', async ({ page }) => {
  await write(page, '[SpedKmh] + 1');
  await expect(hintMarks(page)).toHaveText('[SpedKmh]');
  await expect(errorMarks(page).filter({ hasText: 'SpedKmh' })).toHaveCount(0);
  await expect(listed(page).filter({ hasText: 'Did you mean [SpeedKmh]?' })).toHaveText(/^Hint: /);
  await page.screenshot({ path: test.info().outputPath('hint.png') });
});

test('marks several problems, on later lines and at the end of the text', async ({ page }) => {
  await write(page, "foo(1) +\n[SpedKmh] +\n'é' +");
  await expect(listed(page)).toHaveText([
    /^Error, line 1: Unknown function: foo\./,
    /^Hint, line 2: SpedKmh/,
    /^Error, line 3: Something is missing here\./,
  ]);
  await expect(formula(page).locator('.cm-formula-gap')).toHaveCount(1);
  // From the keyboard: out of the text, onto the list, back at the place.
  await listed(page).filter({ hasText: 'line 2' }).press('Enter');
  await expect(formula(page)).toBeFocused();
  await page.keyboard.type('[Gear]');
  await expect(formula(page)).toContainText('[Gear] +');
  await expect(listed(page).filter({ hasText: 'SpedKmh' })).toHaveCount(0);
});

test('marks a failure of computing on the part that failed', async ({ page }) => {
  await write(page, '1 + [variable.none] * 2');
  await expect(errorMarks(page)).toHaveText('[variable.none] * 2');
  await expect(listed(page).filter({ hasText: 'Null operand for *' })).toHaveCount(1);
  await expect(editor(page).getByText('Null operand for *')).toHaveCount(1);
});

test('lands on a problem clicked in the list', async ({ page }) => {
  await write(page, "'a' +\n  nosuch(1)");
  await expect(errorMarks(page)).toHaveText('nosuch');
  await editor(page).getByRole('button', { name: 'Close' }).click();
  await expect(editor(page)).toHaveCount(0);
  await treeItem(page, 'RectangleItem', 'box').click();

  await openProblems(page);
  await page
    .getByRole('button', { name: /TextItem "label" › Text: formula error: Unknown function/ })
    .click();

  await expect(formula(page)).toBeFocused();
  await expect(errorMarks(page)).toHaveText('nosuch');
  // The name is selected, so typing replaces it.
  await page.keyboard.type('abs');
  await expect(formula(page)).toContainText('abs(1)');
});

test('shows no NCalc errors on a JavaScript formula', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await expect(formula(page)).toBeVisible();
  await expect(formula(page)).not.toHaveText('');
  await expect(formula(page).locator('[class*="cm-formula-error"]')).toHaveCount(0);
  await expect(listed(page)).toHaveCount(0);
});

test('marks a dashboard variable’s formula in the same way', async ({ page }) => {
  await page.goto('/');
  await page
    .getByLabel('Open a dashboard folder')
    .setInputFiles(fileURLToPath(new URL('./fixtures/Variables', import.meta.url)));
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await page
    .getByRole('region', { name: 'Dashboard variables' })
    .getByRole('button', { name: /^Speed( |$)/ })
    .click();
  await formula(page).press('Control+a');
  await page.keyboard.insertText('[variable.Hled] +\n1 + [variable.nothing] * 2');
  await expect(hintMarks(page)).toHaveText(['[variable.Hled]', '[variable.nothing]']);
  await expect(listed(page).filter({ hasText: 'Did you mean [variable.Held]?' })).toHaveCount(1);

  await formula(page).press('Control+a');
  await page.keyboard.insertText('1 + [variable.nothing] * 2');
  await expect(listed(page).filter({ hasText: 'Error: Null operand for *' })).toHaveCount(1);
  await expect(editor(page).getByText('Null operand for *')).toHaveCount(1);
});
