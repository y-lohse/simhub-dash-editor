import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const tab = (page: Page, name: string) => editor(page).getByRole('tab', { name });
const searchField = (page: Page) =>
  editor(page).getByRole('textbox', { name: 'Search the reference' });
const found = (page: Page) => editor(page).getByRole('list', { name: 'Search results' });
const entry = (page: Page, name: string) => editor(page).getByRole('article', { name });
const insert = (page: Page) => editor(page).getByRole('button', { name: 'Insert', exact: true });
const button = (page: Page, name: string) =>
  page.getByLabel('Inspected item').getByRole('button', { name, exact: true });

/** The pixels of the box of the text "label", `none` before a draw. */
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

/** What is drawn once it has stopped changing. */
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

async function find(page: Page, query: string) {
  // The code editor loads on first use and takes the focus when it appears.
  await expect(formula(page)).toBeVisible();
  await tab(page, 'Reference').click();
  await searchField(page).fill(query);
}

/** Opens the entry of the search result whose name is exactly `name`. */
async function openResult(page: Page, name: string) {
  await found(page).getByText(name, { exact: true }).click();
  await expect(entry(page, name)).toBeVisible();
}

async function scrollTop(list: Locator): Promise<number> {
  const element = await list.elementHandle();
  return Number(await (await element.getProperty('scrollTop')).jsonValue());
}

/** Puts the cursor `offset` characters into the formula's first line. */
async function cursorAt(page: Page, offset: number) {
  await formula(page).press('Control+Home');
  for (let i = 0; i < offset; i++) await formula(page).press('ArrowRight');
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

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('search "lap", insert an entry, fill its placeholders; the canvas follows', async ({
  page,
}) => {
  test.slow();
  await button(page, 'Add formula to text').click();
  await expect(result(page)).toHaveText('"hello"');
  const hello = await settledPixels(page);
  await find(page, 'lap');
  await openResult(page, 'driversectorbestlap');

  await formula(page).press('Control+a');
  await insert(page).click();
  await expect(formula(page)).toBeFocused();
  await expect(formula(page)).toHaveText('driversectorbestlap(position, sector, includePrevious)');
  // Each placeholder is selected in turn, so typing replaces it.
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  await page.keyboard.type('1');
  await page.keyboard.press('Tab');
  await page.keyboard.type('true');
  // Back one, and forward again.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('3');
  await page.keyboard.press('Tab');
  await page.keyboard.type('false');
  // Past the last one, then Tab indents again.
  await page.keyboard.press('Tab');
  await expect(formula(page)).toHaveText('driversectorbestlap(2, 3, false)');
  await tab(page, 'Result now').click();
  await expect(result(page)).not.toHaveText('"hello"');
  await expect.poll(() => labelPixels(page)).not.toBe(hello);
  await formula(page).press('Tab');
  expect(await formula(page).textContent()).toBe('driversectorbestlap(2, 3, false)\t');
});

test('an insertion keeps the line breaks and is one step of the text undo', async ({ page }) => {
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(result(page)).toHaveText('"clear"');
  const before = await formula(page).innerText();
  await find(page, 'SpeedKmh');
  await openResult(page, 'SpeedKmh');
  // Over the word `yellow`, on the third line.
  await formula(page).press('Control+Home');
  for (let i = 0; i < 2; i++) await formula(page).press('ArrowDown');
  await formula(page).press('Home');
  await formula(page).press('Shift+End');
  await insert(page).click();
  await expect(formula(page)).toContainText('[SpeedKmh]');
  await expect(formula(page)).not.toContainText("'yellow'");
  // What is typed right after it is a step of its own.
  await page.keyboard.type('7');
  await expect(formula(page)).toContainText('[SpeedKmh]7');
  await formula(page).press('Control+z');
  await expect(formula(page)).not.toContainText('7');
  await expect(formula(page)).toContainText('[SpeedKmh]');
  await formula(page).press('Control+z');
  await expect.poll(() => formula(page).innerText()).toBe(before);
});

test('F1 and Ctrl + click open the entry of a name, and only of a name', async ({ page }) => {
  test.slow();
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(result(page)).toHaveText('"clear"');
  // Whether the browser would still act on F1, asked after the app's own listeners.
  await page.evaluate(`addEventListener('keydown', (event) => {
    if (event.key === 'F1') setTimeout(() => (document.title = String(event.defaultPrevented)));
  })`);

  // Inside `if`.
  await cursorAt(page, 1);
  await formula(page).press('F1');
  await expect(entry(page, 'if')).toBeVisible();
  await expect(page).toHaveTitle('true');
  await expect(formula(page)).toBeFocused();
  // The cursor has stayed between `i` and `f`.
  await page.keyboard.type('i');
  await expect(formula(page)).toContainText('iif(');
  await formula(page).press('Control+z');

  await tab(page, 'Result now').click();
  await formula(page)
    .getByText('[Flag_Yellow]')
    .click({ modifiers: ['Control'] });
  await expect(tab(page, 'Reference')).toHaveAttribute('aria-selected', 'true');
  await expect(entry(page, 'Flag_Yellow')).toBeVisible();

  // A name looks like a link while Cmd or Ctrl is held over it, a text does not.
  const cursor = () =>
    page.evaluate<string>(
      `getComputedStyle([...document.querySelectorAll('.cm-content :hover')].at(-1)).cursor`,
    );
  await formula(page).getByText('[Flag_Yellow]').hover();
  expect(await cursor()).not.toBe('pointer');
  for (const key of ['Meta', 'Control']) {
    await page.keyboard.down(key);
    await expect.poll(cursor).toBe('pointer');
    await page.keyboard.up(key);
    await expect.poll(cursor).not.toBe('pointer');
  }
  await page.keyboard.down('Control');
  await formula(page).getByText("'clear'").hover();
  await expect(page.locator('.cm-editor[data-look-up]')).toHaveCount(1);
  expect(await cursor()).not.toBe('pointer');
  await page.keyboard.up('Control');

  // In a text there is no name.
  await tab(page, 'Result now').click();
  await formula(page).getByText("'clear'").click();
  await page.evaluate(`document.title = ''`);
  await formula(page).press('F1');
  await expect(page).toHaveTitle('true');
  await expect(tab(page, 'Result now')).toHaveAttribute('aria-selected', 'true');

  await formula(page).press('Control+a');
  await formula(page).pressSequentially('nope(1)');
  await cursorAt(page, 2);
  await formula(page).press('F1');
  await expect(editor(page)).toContainText('The reference has no entry for “nope”.');

  // Outside the formula's text it opens nothing, the browser's help included.
  await page.evaluate(`document.title = ''`);
  await searchField(page).press('F1');
  await expect(page).toHaveTitle('true');
});

test('search, scroll and tab stay while the formula editor stays open', async ({ page }) => {
  await button(page, 'Add formula to text').click();
  await find(page, 'e');
  const list = found(page).locator('..');
  await found(page).getByRole('button').nth(30).scrollIntoViewIfNeeded();
  const scrolled = await scrollTop(list);
  expect(scrolled).toBeGreaterThan(100);

  await tab(page, 'Result now').click();
  await expect(result(page)).toHaveText('"hello"');
  await tab(page, 'Reference').click();
  await expect.poll(() => scrollTop(list)).toBe(scrolled);

  // Another setting's formula, in the same editor.
  await button(page, 'Add formula to background').click();
  await expect(tab(page, 'Reference')).toHaveAttribute('aria-selected', 'true');
  await expect(searchField(page)).toHaveValue('e');
  await expect.poll(() => scrollTop(list)).toBe(scrolled);

  await editor(page).getByRole('button', { name: 'Close' }).click();
  await button(page, 'Edit formula of background').click();
  await expect(tab(page, 'Result now')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Reference').click();
  await expect(searchField(page)).toHaveValue('');
});

test('the keyboard searches, moves, opens and inserts; the items stay put', async ({ page }) => {
  await button(page, 'Add formula to text').click();
  await find(page, 'qqqqq');
  await expect(editor(page).getByRole('status')).toHaveText('Nothing found for “qqqqq”.');
  await searchField(page).fill('abs');
  const rows = found(page).getByRole('button');
  await expect(rows.first()).toContainText('abs');
  await searchField(page).press('ArrowDown');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(insert(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(formula(page)).toHaveText("'hello'abs(value)");
  await expect(
    page.getByLabel('Inspected item').getByRole('textbox', { name: 'Left', exact: true }),
  ).toHaveValue('20');
});

test('an input shows its test value as it is now; groups can be browsed', async ({ page }) => {
  await button(page, 'Add formula to text').click();
  await find(page, 'flag yellow');
  await openResult(page, 'Flag_Yellow');
  const value = entry(page, 'Flag_Yellow').getByLabel('Test value');
  await expect(value).toHaveText('0');
  await page.getByRole('tab', { name: 'Test values' }).click();
  // Not read by the dashboard until inserted.
  await formula(page).press('Control+a');
  await insert(page).click();
  await page
    .getByRole('tabpanel', { name: 'Test values' })
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.Flag_Yellow' })
    .fill('1');
  await expect(value).toHaveText('1');

  await editor(page).getByRole('button', { name: '‹ Back' }).click();
  await searchField(page).fill('');
  await editor(page).getByRole('button', { name: /Maths/ }).click();
  await expect(
    editor(page).getByRole('list', { name: 'Maths' }).getByText('abs', { exact: true }),
  ).toBeVisible();
});

test('a JavaScript formula offers no insertion', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await find(page, 'abs');
  await openResult(page, 'abs');
  await expect(insert(page)).toHaveCount(0);
});

test('the dashboard variables are found and inserted', async ({ page }) => {
  const other = fileURLToPath(new URL('./fixtures/OtherValues', import.meta.url));
  await page.getByLabel('Open a dashboard folder').setInputFiles(other);
  await treeItem(page, 'TextItem', 'wheel 3').click();
  await page
    .getByLabel('Inspected item')
    .getByRole('button', { name: /formula (of|to) text$/ })
    .click();
  await find(page, 'doubled');
  await openResult(page, 'Doubled');
  await expect(entry(page, 'Doubled')).toContainText('[SpeedKmh] * 2');
  await formula(page).press('Control+a');
  await insert(page).click();
  await expect(formula(page)).toHaveText('[variable.Doubled]');
});
