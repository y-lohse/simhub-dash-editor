import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './canvas';
import { openTestValues, treeItem } from './editor';

const folder = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

expectNoConsoleErrors();

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('Not shown');
  return box;
};
const boxesOf = (locators: Locator[]) => Promise.all(locators.map(boxOf));

/** Saves a picture of the editor for the pull request, when a folder for it is given. */
async function picture(page: Page, name: string) {
  const to = process.env['SCREENSHOTS'];
  if (to !== undefined) await page.screenshot({ path: `${to}/${name}.png` });
}

/** The button stands right after the name, on its line. */
async function expectAfter(button: Locator, name: Locator) {
  const [after, before] = await boxesOf([button, name]);
  if (after === undefined || before === undefined) throw new Error('Not shown');
  expect(after.x - (before.x + before.width)).toBeGreaterThanOrEqual(0);
  expect(after.x - (before.x + before.width)).toBeLessThanOrEqual(5);
  expect(Math.abs(after.y + after.height / 2 - (before.y + before.height / 2))).toBeLessThan(3);
}

test('in Properties the reset follows the name, and nothing moves with it', async ({ page }) => {
  await open(page, folder('Properties'));
  await treeItem(page, 'RectangleItem', 'box').click();
  const panel = page.getByLabel('Inspected item');
  const field = panel.getByRole('textbox', { name: 'Opacity', exact: true });
  const name = panel.locator('label', { hasText: /^Opacity$/ });
  const reset = panel.getByRole('button', { name: 'Reset opacity', exact: true });
  const formula = panel.getByRole('button', { name: 'Add formula to opacity' });
  await field.scrollIntoViewIfNeeded();
  await expect(reset).toHaveCount(0);
  const parts = [name, field, formula, panel.getByRole('button', { name: /^Pick background$/ })];
  const without = await boxesOf(parts);

  await field.fill('50');
  await field.press('Enter');
  await expect(reset).toHaveText('↺');
  await expect(reset).toHaveAttribute('title', 'Reset');
  expect(await boxesOf(parts)).toEqual(without);
  await expectAfter(reset, name);
  // Only the formula button stands behind the field.
  expect((await boxOf(reset)).x).toBeLessThan((await boxOf(field)).x);
  await picture(page, 'properties');

  // A press that moves is not a drag of the name's number.
  const at = await boxOf(reset);
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + at.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(field).toHaveValue('50');

  await reset.click();
  await expect(reset).toHaveCount(0);
  await expect(field).toHaveValue('100');
  await expect(field).not.toBeFocused();
  expect(await boxesOf(parts)).toEqual(without);
  // One step, which the keys reach at once.
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('50');
  await page.keyboard.press('Control+z');
  await expect(reset).toHaveCount(0);
});

test('by keyboard a reset leaves the focus before the field', async ({ page }) => {
  await open(page, folder('Properties'));
  await treeItem(page, 'RectangleItem', 'box').click();
  const panel = page.getByLabel('Inspected item');
  const field = panel.getByRole('textbox', { name: 'Opacity', exact: true });
  const reset = panel.getByRole('button', { name: 'Reset opacity', exact: true });
  await field.fill('50');
  await field.press('Enter');
  // Back past the slider.
  const slider = panel.getByRole('slider', { name: 'Opacity slider' });
  await field.press('Shift+Tab');
  await expect(slider).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(reset).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('100');
  await expect(page.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(slider).toBeFocused();
});

test('in Test values the reset stands in the same place', async ({ page }) => {
  await open(page, folder('TestValues'));
  await openTestValues(page);
  const input = 'DataCorePlugin.GameData.SpeedKmh';
  const panel = page.getByRole('complementary', { name: 'Properties and test values' });
  const row = panel.getByRole('group', { name: input, exact: true });
  const name = row.getByTitle(input);
  const field = row.getByRole('textbox', { name: input });
  const reset = row.getByRole('button', { name: `Reset ${input}`, exact: true });
  await expect(field).toHaveValue('0');
  await expect(reset).toHaveCount(0);
  const next = panel.getByRole('group', { name: 'GameRawData.FlagShown', exact: true });
  const parts = [name, field, next];
  const without = await boxesOf(parts);

  await field.fill('99');
  await expect(reset).toHaveText('↺');
  await expect(reset).toHaveAttribute('title', 'Reset');
  expect(await boxesOf(parts)).toEqual(without);
  await expectAfter(reset, name);
  await picture(page, 'test-values');

  await reset.focus();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('0');
  await expect(reset).toHaveCount(0);
  expect(await boxesOf(parts)).toEqual(without);
  await expect(row.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(row.locator(':focus')).toHaveCount(1);
});
