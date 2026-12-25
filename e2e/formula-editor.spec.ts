import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openProblems, openTestValues, status, treeItem } from './editor';

// An 800 × 480 screen: the texts "label" (no formula) and "flags" (a formula with Windows line
// breaks and tabs), the rectangles "box" (500,300) and "script" (a JavaScript formula on Left), and
// the empty idle screen "Resting".
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));
const original = readFileSync(`${fixture}/Formulas.djson`, 'utf8');

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The items of the first screen, by name, as JSON text so that key order counts. */
function items(djson: string): Map<unknown, string> {
  const dashboard: unknown = JSON.parse(djson);
  const screens = isObject(dashboard) ? dashboard['Screens'] : undefined;
  const screen: unknown = Array.isArray(screens) ? screens[0] : undefined;
  const list = isObject(screen) ? screen['Items'] : undefined;
  if (!Array.isArray(list)) throw new Error('Not a dashboard');
  return new Map(list.filter(isObject).map((item) => [item['Name'], JSON.stringify(item)]));
}

const before = (name: string) => items(original).get(name) ?? '';

const panel = (page: Page) => page.getByLabel('Inspected item');
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const close = (page: Page) => editor(page).getByRole('button', { name: 'Close' }).click();
const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to SimHub' });
const warning = (page: Page) => page.getByRole('dialog', { name: 'Export with formula errors?' });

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

async function downloaded(page: Page, click: () => Promise<void>): Promise<string> {
  const download = page.waitForEvent('download');
  await click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith('.djson'));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return strFromU8(bytes);
}

const exported = (page: Page) => downloaded(page, () => exportButton(page).click());

/** The canvas colour at a point of the background of "label", as `r,g,b`; `none` before a draw. */
const labelColour = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(30 * ratio), Math.round(50 * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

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
  await expect.poll(() => labelColour(page), { timeout: 15_000 }).toBe('32,32,96');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('a formula added to a text is one undo step, and keeps its last result while broken', async ({
  page,
}) => {
  test.slow();
  await treeItem(page, 'TextItem', 'label').click();
  const written = await settledPixels(page);
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toHaveText("'hello'");
  await expect(formula(page)).toBeFocused();
  await expect(result(page)).toHaveText('"hello"');
  await expect(editor(page).getByText('text', { exact: true })).toBeVisible();
  await expect(button(page, 'Edit formula of text')).toHaveAttribute('aria-pressed', 'true');
  const hello = await settledPixels(page);

  await write(page, "'bye ' + 'now'");
  await expect(result(page)).toHaveText('"bye now"');
  await expect.poll(() => labelPixels(page)).not.toBe(hello);
  const bye = await settledPixels(page);

  await formula(page).pressSequentially(' +');
  await expect(editor(page).getByText(/Something is missing here/)).toBeVisible();
  await expect(editor(page).getByLabel('Value', { exact: true })).toHaveText('"bye now"');
  expect(await settledPixels(page)).toBe(bye);
  const listed = page.getByText(/TextItem "label" › Text: syntax error/);
  await openProblems(page);
  await expect(listed).toBeVisible();

  await formula(page).click();
  await formula(page).press('Control+End');
  await formula(page).pressSequentially(" '!'");
  await expect(result(page)).toHaveText('"bye now!"');
  await expect(listed).toHaveCount(0);

  // The list takes height from the canvas, and the pictures compared must have the same size.
  await status(page)
    .getByRole('button', { name: /problem/ })
    .click();
  await close(page);
  await expect(editor(page)).toHaveCount(0);
  await undo(page);
  await expect(button(page, 'Add formula to text')).toBeVisible();
  await expect.poll(() => labelPixels(page)).toBe(written);
  expect(items(await exported(page)).get('label')).toBe(before('label'));
});

test('the text undo of the editor stays in it; an undo from outside closes a gone formula', async ({
  page,
}) => {
  test.slow();
  await treeItem(page, 'TextItem', 'label').click();
  // A change before the session, which a dashboard undo would revert.
  await panel(page).getByRole('textbox', { name: 'Left', exact: true }).fill('30');
  await panel(page).getByRole('textbox', { name: 'Left', exact: true }).press('Enter');
  await button(page, 'Add formula to background').click();
  await write(page, "'Teal'");
  await expect(result(page)).toHaveText('"Teal"');
  for (let i = 0; i < 12; i++) await formula(page).press('Control+z');
  await expect(formula(page)).toHaveText("'#FF202060'");
  await expect(panel(page).getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('30');
  await formula(page).press('Control+Shift+z');
  await expect(formula(page)).not.toHaveText("'#FF202060'");

  // Canvas and selection keys are text here.
  await write(page, "'s'");
  for (const key of ['Delete', 'Backspace', 'ArrowLeft', 'Shift+Digit1', 'Control+a', 'Escape']) {
    await formula(page).press(key);
  }
  await expect(editor(page)).toBeVisible();
  await expect(treeItem(page, 'TextItem', 'label')).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page).getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('30');

  await undo(page);
  await expect(editor(page)).toHaveCount(0);
  await expect(button(page, 'Add formula to background')).toBeVisible();
  await expect(panel(page).getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('30');
});

test('an undo from outside shows the formula it gives', async ({ page }) => {
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await write(page, "'new'");
  await expect(result(page)).toHaveText('"new"');
  await undo(page);
  await expect(result(page)).toHaveText('"clear"');
  await expect(formula(page)).toContainText('[Flag_Yellow]');
});

test('line breaks and tabs are kept, and an edit changes only what was edited', async ({
  page,
}) => {
  test.slow();
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(formula(page)).toContainText("'clear'");
  await close(page);
  expect(items(await exported(page)).get('flags')).toBe(before('flags'));

  await button(page, 'Edit formula of text').click();
  // To the end of "'clear'", on the fourth line, and one letter back.
  await formula(page).press('Control+Home');
  for (let i = 0; i < 3; i++) await formula(page).press('ArrowDown');
  await formula(page).press('End');
  await formula(page).press('ArrowLeft');
  await formula(page).press('Backspace');
  await formula(page).pressSequentially('n');
  await expect(result(page)).toHaveText('"clean"');
  expect(items(await exported(page)).get('flags')).toBe(before('flags').replace('clear', 'clean'));

  await formula(page).press('End');
  await formula(page).press('Enter');
  await formula(page).press('Tab');
  const added = items(await exported(page)).get('flags') ?? '';
  // The new line is indented like the one above it, then has the typed tab.
  expect(added).toContain("\\t'clean'\\r\\n\\t\\t\\r\\n)\\r\\n");
  expect(added.replaceAll('\\r\\n', '')).not.toContain('\\n');
});

test('the test values of the inputs are those of the Test values tab', async ({ page }) => {
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  const own = editor(page).getByRole('switch', { name: 'DataCorePlugin.GameData.Flag_Yellow' });
  const other = page
    .getByRole('tabpanel', { name: 'Test values' })
    .getByRole('spinbutton', { name: 'DataCorePlugin.GameData.Flag_Yellow' })
    .or(
      page
        .getByRole('tabpanel', { name: 'Test values' })
        .getByRole('switch', { name: 'DataCorePlugin.GameData.Flag_Yellow' }),
    )
    .or(
      page
        .getByRole('tabpanel', { name: 'Test values' })
        .getByRole('textbox', { name: 'DataCorePlugin.GameData.Flag_Yellow' }),
    );
  await openTestValues(page);
  await expect(other).toHaveValue('0');
  await own.or(editor(page).getByRole('textbox', { name: /Flag_Yellow/ })).fill('1');
  await expect(other).toHaveValue('1');
  await expect(result(page)).toHaveText('"yellow"');
});

test('a formula with an error survives a reload and an export, which warns', async ({ page }) => {
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to background').click();
  await write(page, "'broken");
  await expect(editor(page).getByText(/has no closing quote/)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Saved in this browser');

  await page.reload();
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Edit formula of background').click();
  await expect(formula(page)).toHaveText("'broken");

  await exportButton(page).click();
  await expect(warning(page)).toContainText('1 formula has an error');
  let downloads = 0;
  page.on('download', () => downloads++);
  await warning(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(warning(page)).toHaveCount(0);
  expect(downloads).toBe(0);

  await exportButton(page).click();
  const djson = await downloaded(page, () =>
    warning(page).getByRole('button', { name: 'Export anyway' }).click(),
  );
  expect(items(djson).get('label')).toContain(
    '"Bindings":{"BackgroundColor":{"Formula":{"Expression":"\'broken"},"Mode":2}}',
  );
});

test('stopping at the warning of "Export and open" keeps the changes', async ({ page }) => {
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to background').click();
  await write(page, '1 +');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  const replace = page.getByRole('dialog', { name: 'Open another dashboard?' });
  await replace.getByRole('button', { name: 'Export and open' }).click();
  await expect(warning(page)).toBeVisible();
  await warning(page).getByRole('button', { name: 'Cancel' }).click();
  await replace.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'Edit formula of background')).toBeVisible();

  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await replace.getByRole('button', { name: 'Export and open' }).click();
  const djson = await downloaded(page, () =>
    warning(page).getByRole('button', { name: 'Export anyway' }).click(),
  );
  expect(items(djson).get('label')).toContain('"Expression":"1 +"');
  await expect(replace).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);
  await treeItem(page, 'TextItem', 'label').click();
  await expect(button(page, 'Add formula to background')).toBeVisible();
});

test('adding then removing, or an empty value, leaves the item as it was', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'box').click();
  await button(page, 'Add formula to left').click();
  await expect(formula(page)).toHaveText('500.0');
  await editor(page).getByRole('button', { name: 'Remove formula' }).click();
  await expect(editor(page)).toHaveCount(0);

  // No Opacity in the file: nothing is added until something is typed, nor kept once emptied.
  await button(page, 'Add formula to opacity').click();
  await expect(formula(page)).toHaveText('');
  await expect(button(page, 'Add formula to opacity')).toBeVisible();
  await formula(page).pressSequentially('50');
  await expect(button(page, 'Edit formula of opacity')).toBeVisible();
  await formula(page).press('Backspace');
  await formula(page).press('Backspace');
  await expect(button(page, 'Add formula to opacity')).toBeVisible();
  await expect(editor(page)).toBeVisible();

  await panel(page)
    .getByRole('button', { name: /^Border/ })
    .click();
  // The set changed as one has no formula of its own.
  await expect(button(page, 'Add formula to border width')).toHaveCount(0);
  await button(page, 'Edit border width one by one').click();
  await button(page, 'Add formula to border width top').click();
  await formula(page).pressSequentially('3');
  await expect(result(page)).toHaveText('3');
  await editor(page).getByRole('button', { name: 'Remove formula' }).click();
  expect(items(await exported(page)).get('box')).toBe(before('box'));
});

test('a session ends with another item or screen, and writes to neither', async ({ page }) => {
  // "flags" has a formula on its text too.
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to text').click();
  await expect(editor(page)).toBeVisible();
  await treeItem(page, 'TextItem', 'flags').click();
  await expect(button(page, 'Edit formula of text')).toBeVisible();
  await expect(editor(page)).toHaveCount(0);

  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to background').click();
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(editor(page)).toHaveCount(0);

  await button(page, 'Add formula to left').click();
  await page.getByRole('group', { name: 'Game state' }).getByText('Idle').click();
  await expect(page.getByRole('heading', { name: 'Items on Resting' })).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  await page.getByRole('group', { name: 'Game state' }).getByText('Driving').click();
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page)).toHaveCount(0);

  await button(page, 'Edit formula of left').click();
  await page.getByLabel('Screens').getByRole('button', { name: 'Resting' }).click();
  await expect(editor(page)).toHaveCount(0);

  const djson = await exported(page);
  expect(items(djson).get('flags')).toBe(before('flags'));
  expect(items(djson).get('script')).toBe(before('script'));
});

test('a JavaScript formula is shown and cannot be changed', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await expect(formula(page)).toHaveText('return 500;');
  await expect(editor(page)).toContainText('cannot run or change JavaScript');
  await expect(editor(page).getByRole('button', { name: 'Remove formula' })).toHaveCount(0);
  await formula(page).click();
  await page.keyboard.type('x');
  await expect(formula(page)).toHaveText('return 500;');
  expect(items(await exported(page)).get('script')).toBe(before('script'));
});

test('the result shows in static mode, and the editor resizes above a fitting canvas', async ({
  page,
}) => {
  await page.getByRole('radiogroup', { name: 'Canvas mode' }).getByText('Static').click();
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(result(page)).toHaveText('"clear"');

  const canvas = page.getByRole('img', { name: 'Screen preview' });
  const height = async () => (await canvas.boundingBox())?.height ?? 0;
  const separator = editor(page).getByRole('separator', { name: 'Resize formula editor' });
  await expect.poll(height).toBeGreaterThan(200);
  const fitted = await height();
  for (let i = 0; i < 8; i++) await separator.press('ArrowUp');
  await expect.poll(height).toBeLessThan(fitted - 50);
});
