import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { fileName, fileRow, status, treeItem } from './editor';

// A main screen with the text "shown" (no formula), a widget item "row" passing `Value` to
// Row.djson, and the variables Speed, Held and a JavaScript one.
const fixture = fileURLToPath(new URL('./fixtures/Variables', import.meta.url));
const original = readFileSync(`${fixture}/Variables.djson`, 'utf8');

const list = (page: Page) => page.getByRole('region', { name: 'Dashboard variables' });
const rows = (page: Page) => list(page).getByRole('listitem');
const row = (page: Page, name: string) =>
  list(page).getByRole('button', { name: new RegExp(`^${name}( |$)`) });
const value = (page: Page, name: string) => row(page, name).getByTestId('variable-value');
const settings = (page: Page) => page.getByRole('region', { name: 'Variable settings' });
const nameField = (page: Page) => settings(page).getByRole('textbox', { name: 'Name' });
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const names = (page: Page) =>
  rows(page)
    .locator('button > div > p:first-child')
    .allInnerTexts()
    // Without the ƒ, or the mark that takes its place.
    .then((texts) => texts.map((text) => text.replace(/^(ƒ|⚠\uFE0E)\s*/, '')));
const tab = (page: Page, name: 'Properties' | 'Variables') =>
  page.getByRole('tab', { name, exact: true }).click();

async function open(page: Page) {
  await page.goto('/');
  await page.locator('input[webkitdirectory]').setInputFiles(fixture);
  await expect(page.getByRole('tree', { name: 'Items' })).toBeVisible();
  await tab(page, 'Variables');
  await expect(value(page, 'Speed')).toHaveText('12');
}

/** Replaces the whole formula by typing it. */
async function write(page: Page, text: string) {
  await formula(page).press('Control+a');
  await formula(page).pressSequentially(text);
}

/** Undo from outside any field. */
async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

async function rename(page: Page, to: string) {
  await nameField(page).fill(to);
  await nameField(page).press('Enter');
}

async function exported(page: Page): Promise<Record<string, string>> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  return Object.fromEntries(
    Object.entries(files).map(
      ([path, bytes]) => [path.replace(/^.*[\\/]/, ''), strFromU8(bytes)] as const,
    ),
  );
}

test('Variables stays beside the screens when switching files and selecting items', async ({
  page,
}) => {
  await open(page);
  await fileName(page, 'Row').click();
  await expect(value(page, 'Value')).toHaveText('12');
  await expect(fileRow(page, 'Row')).toBeInViewport();
  await expect(row(page, 'Value')).toBeInViewport();
  await fileName(page, 'Variables').click();
  await expect(value(page, 'Speed')).toHaveText('12');
  await treeItem(page, 'TextItem', 'shown').click();
  await expect(row(page, 'Speed')).toBeVisible();
});

test('Variables keeps the list above the selected settings on the right', async ({ page }) => {
  await open(page);
  await row(page, 'Held').click();
  const panel = page
    .getByRole('complementary', { name: 'Properties and test values' })
    .getByRole('tabpanel', { name: 'Variables' });
  await expect(panel.getByRole('list', { name: 'Variables of Variables.djson' })).toBeInViewport();
  await expect(panel.getByRole('textbox', { name: 'Name' })).toHaveValue('Held');
  await expect(panel).not.toContainText('.djson');
  const box = await list(page).boundingBox();
  if (!box) throw new Error('Missing variable list');
  expect((await settings(page).boundingBox())?.y).toBeGreaterThanOrEqual(box.y + box.height);
});

test('Variables explains a passed number only while it replaces the formula', async ({ page }) => {
  await open(page);
  await fileName(page, 'Row').click();
  await row(page, 'Value').click();
  const displayed = settings(page).getByLabel('Result', { exact: true });
  const text = 'The dashboard passes this value, so the formula is not used.';
  const note = settings(page).getByText(text, { exact: true });
  const noteInEditor = editor(page).getByText(text, { exact: true });
  await expect(
    settings(page).getByRole('group', { name: 'Formula' }).getByLabel('Formula', { exact: true }),
  ).toHaveText('false');
  await expect(displayed).toHaveText('12');
  await expect(settings(page).getByText('number', { exact: true })).toBeVisible();
  await expect(note).toBeVisible();
  await expect(result(page)).toHaveText('12');
  await expect(noteInEditor).toBeVisible();
  await settings(page)
    .getByRole('checkbox', { name: 'Use the value passed by the dashboard' })
    .uncheck();
  await expect(displayed).toHaveText('false');
  await expect(note).toHaveCount(0);
  await expect(noteInEditor).toHaveCount(0);
});

test('adds, uses, renames, reorders and deletes a variable, undoing each', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);

  // Add.
  await list(page)
    .getByRole('button', { name: /^Add a variable to / })
    .click();
  await expect(nameField(page)).toHaveValue('Variable1');
  await expect(nameField(page)).toBeFocused();
  await expect.poll(() => names(page)).toEqual(['Speed', 'Held', 'Script', 'Variable1']);
  await undo(page);
  await expect(rows(page)).toHaveCount(3);
  await expect(settings(page)).toBeHidden();
  await page.keyboard.press('Control+Shift+z');
  await expect(rows(page)).toHaveCount(4);

  await write(page, '[variable.Speed] * 2');
  await expect(result(page)).toHaveText('24');
  await expect(value(page, 'Variable1')).toHaveText('24');
  // All that was typed is one step.
  await undo(page);
  await expect(formula(page)).toHaveText('');
  await expect(rows(page)).toHaveCount(4);
  await page.keyboard.press('Control+Shift+z');
  await expect(formula(page)).toHaveText('[variable.Speed] * 2');

  // Use it in a text.
  await tab(page, 'Properties');
  await treeItem(page, 'TextItem', 'shown').click();
  await expect(settings(page)).toBeHidden();
  await page
    .getByLabel('Inspected item')
    .getByRole('button', { name: 'Add formula to text', exact: true })
    .click();
  await write(page, "'now ' + [variable.Variable1]");
  await expect(result(page)).toHaveText('"now 24"');

  // Rename: the text, in another case too, follows; the message names what cannot.
  await tab(page, 'Variables');
  await row(page, 'Variable1').click();
  await expect(formula(page)).toContainText('[variable.Speed] * 2');
  await nameField(page).fill('speed');
  await expect(settings(page)).toContainText('Another variable is already called “Speed”.');
  await nameField(page).fill('Double');
  await nameField(page).press('Enter');
  await expect(row(page, 'Double')).toBeVisible();
  await expect(value(page, 'Double')).toHaveText('24');
  await tab(page, 'Properties');
  await treeItem(page, 'TextItem', 'shown').click();
  await expect(page.getByLabel('Inspected item')).toContainText("'now ' + [variable.Double]");
  await undo(page);
  await expect(page.getByLabel('Inspected item')).toContainText("'now ' + [variable.Variable1]");
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByLabel('Inspected item')).toContainText("'now ' + [variable.Double]");

  // Reorder, without the mouse: above what it reads, it still has last frame's value.
  await tab(page, 'Variables');
  await row(page, 'Double').press('Alt+ArrowUp');
  await expect.poll(() => names(page)).toEqual(['Speed', 'Held', 'Double', 'Script']);
  await expect(value(page, 'Double')).toHaveText('24');
  await undo(page);
  await expect.poll(() => names(page)).toEqual(['Speed', 'Held', 'Script', 'Double']);

  // Delete, although the text uses it. The key is the focused row's, not the selected item's.
  await tab(page, 'Properties');
  await treeItem(page, 'TextItem', 'shown').click();
  await tab(page, 'Variables');
  await row(page, 'Double').press('Delete');
  await expect(rows(page)).toHaveCount(3);
  await status(page)
    .getByRole('button', { name: /problem/ })
    .click();
  await expect(
    page.getByRole('button', { name: /variable\.double is read but never defined/ }),
  ).toBeVisible();
  await undo(page);
  await expect(value(page, 'Double')).toHaveText('24');
  await expect(
    page.getByRole('button', { name: /variable\.double is read but never defined/ }),
  ).toBeHidden();

  expect(errors).toEqual([]);
});

test('renames in a widget file and in what is passed to it', async ({ page }) => {
  await open(page);
  await fileName(page, 'Row').click();
  // What the item "row" passes, as the first one showing the file.
  await expect(value(page, 'Value')).toHaveText('12');
  await row(page, 'Value').click();
  await expect(
    settings(page).getByRole('checkbox', { name: 'Use the value passed by the dashboard' }),
  ).toBeChecked();
  await rename(page, 'Shown');
  await expect(row(page, 'Shown')).toBeVisible();

  const files = await exported(page);
  expect(files['Row.djson']).toContain('"VariableName":"Shown"');
  expect(files['Row.djson']).toContain('[variable.Shown]');
  expect(files['Variables.djson']).toContain('"VariableName":"Shown"');
  // The main dashboard's own formulas are its own.
  expect(files['Variables.djson']).toContain('"VariableName":"Speed"');
});

test('says which formulas a rename did not change', async ({ page }) => {
  await open(page);
  await row(page, 'Speed').click();
  await rename(page, 'Pace');

  const notice = page.getByRole('alert');
  await expect(notice).toContainText('variable “Script” (JavaScript)');
  await expect(notice).toContainText('“built” › Text (builds the name)');
  await undo(page);
  await expect(notice).toBeHidden();
  await expect(row(page, 'Speed')).toBeVisible();
});

test('drags a variable to another place, and Esc leaves the selection', async ({ page }) => {
  await open(page);
  const held = rows(page).filter({ hasText: 'Held' });
  await held.dragTo(rows(page).filter({ hasText: 'Speed' }), { targetPosition: { x: 20, y: 3 } });
  await expect.poll(() => names(page)).toEqual(['Held', 'Speed', 'Script']);
  await undo(page);
  await expect.poll(() => names(page)).toEqual(['Speed', 'Held', 'Script']);
  // Down, to right below the next one.
  const { height } = (await held.boundingBox()) ?? { height: 0 };
  await rows(page)
    .filter({ hasText: 'Speed' })
    .dragTo(held, { targetPosition: { x: 20, y: height - 3 } });
  await expect.poll(() => names(page)).toEqual(['Held', 'Speed', 'Script']);
  await undo(page);
  await expect.poll(() => names(page)).toEqual(['Speed', 'Held', 'Script']);

  // Selecting leaves the keys with the row; F2 goes to the name.
  await row(page, 'Held').click();
  await expect(settings(page)).toBeVisible();
  await expect(formula(page)).toContainText('[variable.Speed] + 1');
  await expect(row(page, 'Held')).toBeFocused();
  await row(page, 'Held').press('F2');
  await expect(nameField(page)).toBeFocused();
  await settings(page).getByRole('checkbox', { name: 'Compute only once' }).check();
  await expect(settings(page).getByRole('checkbox', { name: 'Compute only once' })).toBeChecked();
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await expect(editor(page)).toBeHidden();
  await tab(page, 'Properties');
  await expect(page.getByRole('region', { name: 'Screen settings' })).toBeVisible();
});

test('leaves an unedited dashboard as it was', async ({ page }) => {
  await open(page);
  await row(page, 'Speed').click();
  await expect(result(page)).toHaveText('12');
  const files = await exported(page);
  expect(files['Variables.djson']).toBe(original);
});
