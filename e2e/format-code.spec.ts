import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';

// An 800 × 480 screen: the text "label" without a formula, the rectangle "box", and "script" with a
// JavaScript formula on Left.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const panel = (page: Page) => page.getByLabel('Inspected item');
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const code = (page: Page) => editor(page).getByRole('textbox', { name: 'Format code' });
const problem = (page: Page) => editor(page).getByRole('alert');
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const value = (page: Page) => editor(page).getByLabel('Value', { exact: true });
const codesLink = (page: Page) => editor(page).getByRole('button', { name: 'Format codes' });

async function write(page: Page, text: string) {
  await formula(page).press('Control+a');
  await formula(page).pressSequentially(text);
}

/** Undo from outside any field. */
async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

async function exported(page: Page): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith('.djson'));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return strFromU8(bytes);
}

/** The pixels of the box of "label", to compare two pictures of the same size. */
const labelPixels = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const box = document.createElement('canvas');
    box.width = 300;
    box.height = 80;
    box.getContext('2d').drawImage(
      canvas, 20 * ratio, 40 * ratio, 300 * ratio, 80 * ratio, 0, 0, 300, 80);
    return box.toDataURL();
  })()`);

/** What is drawn once it has stopped changing: the editor resizes the canvas. */
async function settledPixels(page: Page): Promise<string> {
  let last = '';
  await expect
    .poll(async () => {
      const now = await labelPixels(page);
      const same = now !== 'none' && now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

async function openSpeed(page: Page) {
  await treeItem(page, 'TextItem', 'label').click();
  await panel(page).getByRole('button', { name: 'Add formula to text', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await write(page, '[SpeedKmh]');
  await editor(page)
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .fill('84');
  await expect(result(page)).toHaveText('84');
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
  await expect(treeItem(page, 'TextItem', 'label')).toBeVisible({ timeout: 15_000 });
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('a format code writes a speed, is one undo step and leaves the export when emptied', async ({
  page,
}) => {
  test.slow();
  await openSpeed(page);
  const plain = await settledPixels(page);
  expect(await exported(page)).not.toContain('FormatString');

  await code(page).pressSequentially('0.0');
  await expect(value(page)).toHaveText('"84.0"');
  await expect(result(page)).toHaveText('84');
  await expect.poll(() => labelPixels(page)).not.toBe(plain);
  await expect(problem(page)).toHaveCount(0);
  expect(await exported(page)).toContain('"FormatString":"0.0"');

  // One step for all that was typed, and the formula stays.
  await undo(page);
  await expect(code(page)).toHaveValue('');
  await expect(formula(page)).toHaveText('[SpeedKmh]');
  await expect.poll(() => labelPixels(page)).toBe(plain);
  await page.keyboard.press('Control+Shift+z');
  await expect(code(page)).toHaveValue('0.0');
  await expect(value(page)).toHaveText('"84.0"');

  // Emptied by the keys that delete items elsewhere.
  await code(page).press('End');
  for (let i = 0; i < 3; i++) await code(page).press('Backspace');
  await expect(value(page)).toHaveCount(0);
  await expect.poll(() => labelPixels(page)).toBe(plain);
  await expect(treeItem(page, 'TextItem', 'label')).toBeVisible();
  expect(await exported(page)).not.toContain('FormatString');

  // Another item while typing: the code stays with the one it was typed for.
  await code(page).pressSequentially('000');
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(editor(page)).toHaveCount(0);
  await undo(page);
  await treeItem(page, 'TextItem', 'label').click();
  await panel(page).getByRole('button', { name: 'Edit formula of text', exact: true }).click();
  await expect(code(page)).toHaveValue('');
});

test('a formula that gives no text has no format code', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'box').click();
  await panel(page)
    .getByRole('button', { name: /formula.*left/i })
    .click();
  await expect(formula(page)).toBeFocused();
  await expect(code(page)).toHaveCount(0);
  await expect(codesLink(page)).toHaveCount(0);
});

test('a code that does not fit or is invalid is said once, under the field', async ({ page }) => {
  await openSpeed(page);
  await code(page).fill('mm\\:ss');
  await expect(problem(page)).toHaveText('Does not fit a number: this is a duration or date code.');
  await expect(code(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(code(page)).toHaveAccessibleDescription(/Does not fit a number/);

  await code(page).fill('t');
  await expect(problem(page)).toHaveText('Does not fit a number: this is a duration or date code.');
  // Shown once the result has followed the code; before that nothing could be said twice.
  await expect(editor(page).getByText('Keeps')).toBeVisible();
  await expect(editor(page).getByText(/FormatString|Invalid numeric format/)).toHaveCount(0);

  await code(page).fill('0');
  await expect(problem(page)).toHaveCount(0);
  await expect(code(page)).not.toHaveAttribute('aria-invalid', 'true');

  await write(page, "'P' + '1'");
  await expect(problem(page)).toHaveText(
    'Not used: the result is text, which is written as it is.',
  );
});

test('the link lists the codes for the kind of value, by keyboard', async ({ page }) => {
  await openSpeed(page);
  await codesLink(page).press('Enter');
  const numbers = editor(page).getByRole('list', { name: 'Format codes for numbers' });
  await expect(numbers.getByRole('button').first()).toBeFocused();
  await expect(numbers.getByRole('button', { name: /^0 \(number/ })).toBeVisible();
  await expect(numbers.getByRole('button', { name: /duration/ })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(editor(page).getByRole('article')).toContainText('for numbers');
  await editor(page).getByRole('button', { name: 'Back' }).press('Enter');
  await expect(numbers.getByRole('button').first()).toBeFocused();

  await write(page, 'secondstotimespan(83)');
  await editor(page).getByRole('tab', { name: 'Result now' }).click();
  await expect(editor(page).getByText('duration', { exact: true })).toBeVisible();
  await codesLink(page).press('Enter');
  const durations = editor(page).getByRole('list', { name: 'Format codes for durations' });
  await expect(durations.getByRole('button', { name: /^mm|^m, mm \(duration/ })).toBeVisible();
  await expect(durations.getByRole('button', { name: /number/ })).toHaveCount(0);
});

test('looking at an empty code of the file changes nothing', async ({ page }, testInfo) => {
  const djson = readFileSync(`${fixture}/Formulas.djson`, 'utf8').replace(
    '"TargetPropertyName": "Text",',
    '"TargetPropertyName": "Text", "FormatString": "",',
  );
  const folder = testInfo.outputPath('Formulas');
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/Formulas.djson`, djson);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect(treeItem(page, 'TextItem', 'flags')).toBeVisible();
  const before = await exported(page);
  expect(before).toContain('"FormatString":""');

  await treeItem(page, 'TextItem', 'flags').click();
  await panel(page).getByRole('button', { name: 'Edit formula of text', exact: true }).click();
  await code(page).focus();
  await codesLink(page).press('Enter');
  await expect(editor(page).getByRole('list', { name: 'Format codes' })).toBeVisible();
  expect(await exported(page)).toBe(before);
});

test('in static mode the result and the code still follow each other', async ({ page }) => {
  await openSpeed(page);
  await page.getByRole('radiogroup', { name: 'Canvas mode' }).getByText('Static').click();
  await code(page).fill('0.00');
  await expect(value(page)).toHaveText('"84.00"');
  await expect(problem(page)).toHaveCount(0);
  expect(await exported(page)).toContain('"FormatString":"0.00"');
});

test('a JavaScript formula shows its code and keeps it', async ({ page }, testInfo) => {
  // Its formula is on a number; the fixture has none on a text, so the text gets one here.
  const djson = readFileSync(`${fixture}/Formulas.djson`, 'utf8').replace(
    '"Name": "label",',
    '"Name": "label", "Bindings": { "Text": { "Formula": { "Expression": "return 1;", ' +
      '"Interpreter": 1 }, "FormatString": "0.00", "Mode": 2 } },',
  );
  const folder = testInfo.outputPath('Formulas');
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/Formulas.djson`, djson);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await treeItem(page, 'TextItem', 'label').click();
  await panel(page).getByRole('button', { name: 'Edit formula of text', exact: true }).click();
  await expect(code(page)).toHaveValue('0.00');
  await expect(code(page)).toHaveAttribute('readonly', '');
});
