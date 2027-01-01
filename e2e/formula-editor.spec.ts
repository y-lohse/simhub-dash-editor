import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { treeItem, undoOutsideFields, writeFormula } from './editor';

// An 800 × 480 screen: the texts "label" (no formula) and "flags" (a formula), the rectangles "box"
// and "script" (a JavaScript formula on Left).
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));
// The formula of "still" never changes, so nothing renders its editor again.
const counting = fileURLToPath(new URL('./fixtures/Counting', import.meta.url));

const panel = (page: Page) => page.getByLabel('Inspected item');
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const left = (page: Page) => panel(page).getByRole('textbox', { name: 'Left', exact: true });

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

async function open(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
}

expectNoConsoleErrors();

test('a formula is written, shows its result on the canvas, and is undone', async ({ page }) => {
  await open(page, fixture);
  await treeItem(page, 'TextItem', 'label').click();
  const written = await settledPixels(page);
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toBeFocused();
  await expect(formula(page)).toHaveText('');
  const empty = await settledPixels(page);
  // ƒ again closes the editor, and keeps the focus.
  await button(page, 'Add formula to text').click();
  await expect(editor(page)).toHaveCount(0);
  await expect(button(page, 'Add formula to text')).toBeFocused();
  await button(page, 'Add formula to text').click();
  await expect(formula(page)).toBeFocused();
  await writeFormula(page, "'bye ' + 'now'");
  await expect(result(page)).toHaveText('"bye now"');
  await expect.poll(() => labelPixels(page)).not.toBe(empty);

  // Another item ends the session, and keeps nothing of it.
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(editor(page)).toHaveCount(0);
  await expect(button(page, 'Add formula to background')).toBeVisible();
  await undoOutsideFields(page);
  await treeItem(page, 'TextItem', 'label').click();
  await expect(button(page, 'Add formula to text')).toBeVisible();
  await expect.poll(() => labelPixels(page)).toBe(written);

  // The editor cannot write JavaScript, so it must not change it.
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await expect(formula(page)).toHaveText('return 500;');
  await formula(page).click();
  await page.keyboard.type('x');
  await expect(formula(page)).toHaveText('return 500;');
});

test("the editor's undo and the app's stay apart", async ({ page }) => {
  await open(page, fixture);
  await treeItem(page, 'TextItem', 'label').click();
  // A change before the session, which a dashboard undo would revert.
  const before = await left(page).inputValue();
  await left(page).fill('30');
  await left(page).press('Enter');
  // ƒ twice with nothing typed is no undo step: one undo still takes the change above back.
  await button(page, 'Add formula to background').click();
  await expect(formula(page)).toBeFocused();
  await button(page, 'Add formula to background').click();
  await expect(editor(page)).toHaveCount(0);
  await undoOutsideFields(page);
  await expect(left(page)).toHaveValue(before);
  await left(page).fill('30');
  await left(page).press('Enter');
  await button(page, 'Add formula to background').click();
  await writeFormula(page, "'Teal'");
  await expect(result(page)).toHaveText('"Teal"');
  for (let i = 0; i < 12; i++) await formula(page).press('Control+z');
  await expect(formula(page)).toHaveText('');
  await expect(left(page)).toHaveValue('30');

  // An undo from outside shows the formula it gives, not what was typed.
  await treeItem(page, 'TextItem', 'flags').click();
  await button(page, 'Edit formula of text').click();
  await writeFormula(page, "'new'");
  await expect(result(page)).toHaveText('"new"');
  await undoOutsideFields(page);
  await expect(result(page)).toHaveText('"clear"');
  await expect(formula(page)).toContainText('[Flag_Yellow]');
});

test('an editor that arrives late leaves the focus in the field the user went to', async ({
  page,
}) => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(/\/CodeEditor[-.][^/]*$/, async (route) => {
    await held;
    await route.continue();
  });
  await open(page, counting);
  await treeItem(page, 'TextItem', 'still').click();
  await button(page, 'Edit formula of text').click();
  await expect(editor(page)).toContainText('Loading the editor…');
  await left(page).focus();
  arrive();
  await expect(formula(page)).toBeVisible();
  await expect(left(page)).toBeFocused();
});
