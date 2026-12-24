import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const button = (page: Page, name: string) =>
  page.getByLabel('Inspected item').getByRole('button', { name, exact: true });
// The list and the tips are outside the editor, so that no panel cuts them off.
const list = (page: Page) => page.getByRole('listbox');
const active = (page: Page) => list(page).getByRole('option', { selected: true });
const activeName = (page: Page) => active(page).locator('.cm-completionLabel');
const reminder = (page: Page) => page.getByRole('status', { name: 'Argument help' });
const tip = (page: Page) => page.getByRole('tooltip');

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('Not shown');
  return found;
}

/** Wholly inside the 1280 × 720 window, and nothing drawn over its corners. */
async function expectFullyVisible(locator: Locator) {
  await expect(locator).toBeVisible();
  const style = await locator.getAttribute('class');
  const selector = `.${(style ?? '').split(' ').join('.')}`;
  await expect
    .poll(() =>
      locator.page().evaluate<boolean>(`(() => {
        const element = document.querySelector('${selector}');
        const { left, top, right, bottom } = element.getBoundingClientRect();
        const inside = (x, y) => element.contains(document.elementFromPoint(x, y));
        return (
          left >= 0 && top >= 0 && right <= 1280 && bottom <= 720 &&
          inside(left + 3, top + 3) && inside(right - 3, top + 3) &&
          inside(left + 3, bottom - 3) && inside(right - 3, bottom - 3)
        );
      })()`),
    )
    .toBe(true);
}

/** Opens a new, empty formula on the text of "label". */
async function emptyFormula(page: Page) {
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await expect(formula(page)).toHaveText('');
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

test('write if([Flag_Yellow], 1, 0) using suggestions only', async ({ page }) => {
  test.slow();
  await emptyFormula(page);
  await page.keyboard.type('if');
  await expect(activeName(page)).toHaveText('if');
  await expect(active(page)).toContainText('depending on a condition');
  await expectFullyVisible(page.locator('.cm-tooltip-autocomplete'));
  // A screen reader follows the active option from the text.
  await expect(formula(page)).toHaveAttribute(
    'aria-activedescendant',
    (await active(page).getAttribute('id')) ?? 'none',
  );
  await page.keyboard.press('Enter');
  await expect(formula(page)).toHaveText('if(condition, whenTrue, whenFalse)');
  await expect(list(page)).toHaveCount(0);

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
  await page.keyboard.press('Tab');
  await expect(formula(page)).toHaveText('if([Flag_Yellow], 1, 0)');
  await expect(result(page)).toHaveText('0');
});

test('arrows choose; Esc closes the list and nothing else; undo takes it back', async ({
  page,
}) => {
  test.slow();
  const left = page
    .getByLabel('Inspected item')
    .getByRole('textbox', { name: 'Left', exact: true });
  await emptyFormula(page);
  await page.keyboard.type('ab');
  await expect(activeName(page)).toHaveText('abs');
  await page.keyboard.press('ArrowDown');
  await expect(activeName(page)).not.toHaveText('abs');
  await page.keyboard.press('ArrowUp');
  await expect(activeName(page)).toHaveText('abs');
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(editor(page)).toBeVisible();
  await expect(left).toHaveValue('20');
  // Enter is a line break again.
  await page.keyboard.press('Enter');
  await expect(formula(page).locator('.cm-line')).toHaveCount(2);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Control+Space');
  await expect(activeName(page)).toHaveText('abs');
  await page.keyboard.press('Enter');
  await expect(formula(page)).toHaveText('abs(value)');
  await page.keyboard.press('Control+z');
  await expect(formula(page)).toHaveText('ab');
  await page.keyboard.press('Control+y');
  await expect(formula(page)).toHaveText('abs(value)');
  // The whole session is one step of the dashboard's undo.
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expect(editor(page)).toHaveCount(0);
  await expect(button(page, 'Add formula to text')).toBeVisible();
});

test('a bracket typed with AltGr opens the list; nothing opens it in quotes', async ({ page }) => {
  await emptyFormula(page);
  const session = await page.context().newCDPSession(page);
  // As a Mac's AZERTY keyboard sends it: Alt held.
  const key = { key: '[', code: 'Digit5', windowsVirtualKeyCode: 53, modifiers: 1 };
  await session.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '[', ...key });
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await expect(formula(page)).toHaveText('[');
  await expect(list(page)).toBeVisible();

  await formula(page).press('Control+a');
  await page.keyboard.type("'ab");
  await expect(formula(page)).toHaveText("'ab");
  await expect(list(page)).toHaveCount(0);
  await page.keyboard.press('Control+Space');
  await page.keyboard.type(' [');
  await expect(formula(page)).toHaveText("'ab [");
  await expect(list(page)).toHaveCount(0);
});

test('an input accepted in a formula keeps its line breaks and the rest', async ({ page }) => {
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(result(page)).toHaveText('"clear"');
  const before = await formula(page).innerText();
  await formula(page).press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('[SpeedKm');
  await expect(activeName(page)).toHaveText('SpeedKmh');
  await page.keyboard.press('Enter');
  await expect.poll(() => formula(page).innerText()).toBe(`${before}\n[SpeedKmh]`);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  // The formula no longer parses, which the export says first.
  await page.getByRole('button', { name: 'Export anyway' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const djson = Object.entries(files).find(([name]) => name.endsWith('.djson'))?.[1];
  expect(djson && strFromU8(djson)).toContain('\\r\\n[SpeedKmh]"');
});

test('the current argument is named above the line, in nested calls', async ({ page }) => {
  test.slow();
  await emptyFormula(page);
  await page.keyboard.type("if([Gear] = 'a,b)', round(");
  await expect(reminder(page)).toContainText('round(');
  await expect(reminder(page).locator('strong')).toHaveText('value');
  await page.keyboard.type('[SpeedKmh], ');
  await expect(reminder(page).locator('strong')).toHaveText('decimals');
  await expect(reminder(page)).toContainText('decimals (whole number');
  await page.keyboard.type('1, ');
  await expect(reminder(page)).toContainText('round takes no further argument.');
  await formula(page).press('Backspace');
  await formula(page).press('Backspace');
  await page.keyboard.type('), ');
  await expect(reminder(page).locator('strong')).toHaveText('whenFalse');
  await expectFullyVisible(reminder(page));
  const line = await box(formula(page).locator('.cm-activeLine, .cm-line').first());
  const shown = await box(reminder(page));
  expect(shown.y + shown.height).toBeLessThanOrEqual(line.y + 1);

  // The list and the reminder do not cover each other.
  await page.keyboard.type('ab');
  await expectFullyVisible(page.locator('.cm-tooltip-autocomplete'));
  await expectFullyVisible(reminder(page));
  await page.keyboard.press('Escape');
  await formula(page).press('Backspace');
  await formula(page).press('Backspace');
  await page.keyboard.type('0)');
  await expect(reminder(page)).toHaveCount(0);
});

test('at the foot of the editor the list and the reminder both stay clear', async ({ page }) => {
  test.slow();
  await emptyFormula(page);
  await page.keyboard.type('round(');
  for (let i = 0; i < 9; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('ab');
  await expectFullyVisible(page.locator('.cm-tooltip-autocomplete'));
  await expectFullyVisible(reminder(page));
  const line = await box(formula(page).locator('.cm-line').last());
  for (const shown of [await box(list(page)), await box(reminder(page))]) {
    expect(shown.y + shown.height <= line.y + 1 || shown.y >= line.y + line.height - 1).toBe(true);
  }
});

test('hovering a function or an input shows its entry', async ({ page }) => {
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await expect(result(page)).toHaveText('"clear"');
  await formula(page).getByText('if', { exact: true }).hover();
  await expect(tip(page)).toContainText('if(condition, whenTrue, whenFalse)');
  await expect(tip(page)).toContainText('returned if the condition is true');
  await expect(tip(page).getByRole('button')).toHaveCount(0);
  await expectFullyVisible(tip(page));
  await page.mouse.move(600, 100);
  await expect(tip(page)).toHaveCount(0);
  await formula(page).getByText('[Flag_Yellow]').hover();
  await expect(tip(page)).toContainText('Test value: 0');
  await expectFullyVisible(tip(page));
});

test('a JavaScript formula has no help', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('Control+Space');
  await expect(formula(page)).not.toHaveAttribute('aria-autocomplete', 'list');
  await expect(list(page)).toHaveCount(0);
  await expect(reminder(page)).toHaveCount(0);
});
