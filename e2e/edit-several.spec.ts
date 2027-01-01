import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { click, expectNoConsoleErrors, exported, itemIn, open } from './canvas';
import { treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Several', import.meta.url));
const original = readFileSync(`${fixture}/Several.djson`, 'utf8');

expectNoConsoleErrors();
const panel = (page: Page) => page.getByLabel('Inspected items');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const text = (page: Page) => exported(page, 'Several.djson');
const NAMES = ['first', 'second', 'third'];

async function selectTexts(page: Page) {
  for (const [index, name] of NAMES.entries()) {
    await treeItem(page, 'TextItem', name).click(
      index === 0 ? {} : { modifiers: ['ControlOrMeta'] },
    );
  }
  await expect(panel(page)).toContainText('3 items selected');
}

/** The fields keep the undo keys to themselves. */
async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

const valuesIn = (djson: string, key: string) => NAMES.map((name) => itemIn(djson, name)[key]);

test('a draft stays with its original items when the selection changes', async ({ page }) => {
  await open(page, fixture);
  const box = treeItem(page, 'RectangleItem', 'box');
  await box.click();
  const width = page
    .getByLabel('Inspected item', { exact: true })
    .getByRole('textbox', { name: 'Width', exact: true });
  await width.fill('122');
  await click(page, 150, 70);
  await expect(width).toHaveValue('300');
  await expect(treeItem(page, 'TextItem', 'first')).toHaveAttribute('aria-selected', 'true');
  await treeItem(page, 'TextItem', 'second').click({ modifiers: ['ControlOrMeta'] });
  await expect(field(page, 'Width')).toHaveValue('300');
  await field(page, 'Width').fill('111');
  await box.click({ modifiers: ['ControlOrMeta'] });
  await expect(field(page, 'Width')).toHaveAttribute('placeholder', 'Mixed');
  const after = await text(page);
  expect(valuesIn(after, 'Width')).toEqual([111, 111, 300]);
  expect(itemIn(after, 'box')).toEqual({ ...itemIn(original, 'box'), Width: 122 });
});

test('several items move relative to their own positions without changing a formula', async ({
  page,
}) => {
  await open(page, fixture);
  const before = await text(page);
  await selectTexts(page);
  await treeItem(page, 'TextItem', 'speed').click({ modifiers: ['ControlOrMeta'] });
  const left = field(page, 'Left');
  await expect(panel(page).getByRole('group', { name: 'Left', exact: true })).toContainText(
    'Set by a formula',
  );
  await expect(left).toHaveCount(0);
  await page
    .getByRole('radiogroup', { name: 'Canvas mode' })
    .getByText('Static', { exact: true })
    .click();
  await expect(left).toHaveAttribute('placeholder', 'Mixed');
  await left.fill('+10');
  await left.press('Enter');
  const after = await text(page);
  expect(valuesIn(after, 'Left')).toEqual([30, 70, 110]);
  expect(itemIn(after, 'speed')).toEqual({ ...itemIn(original, 'speed'), Left: 30 });
  await undo(page);
  await expect(left).toHaveAttribute('placeholder', 'Mixed');
  expect(await text(page)).toBe(before);
});

test('one use of the colour picker is one step, and Esc takes it back', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  await selectTexts(page);
  const pick = panel(page).getByRole('button', { name: 'Pick text colour' });
  const colour = field(page, 'Text colour');
  await expect(colour).toHaveAttribute('placeholder', 'Mixed');
  await colour.focus();
  await colour.press('Tab');
  expect(await text(page)).toBe(before);
  await pick.click();
  const alpha = page.getByRole('slider', { name: 'Opacity', exact: true });
  // Starts from the first item's colour, not from a transparent one.
  await alpha.press('ArrowLeft');
  await expect(colour).toHaveValue('#F2FF0000');
  await alpha.press('ArrowLeft');
  await expect(colour).toHaveValue('#E6FF0000');
  await alpha.press('Escape');
  await expect(colour).toHaveValue('');
  expect(await text(page)).toBe(before);

  await pick.click();
  await alpha.press('ArrowLeft');
  await alpha.press('ArrowLeft');
  await expect(colour).toHaveValue('#E6FF0000');
  await field(page, 'Left').click();
  expect(valuesIn(await text(page), 'TextColor')).toEqual(NAMES.map(() => '#E6FF0000'));
  await undo(page);
  await expect(colour).toHaveAttribute('placeholder', 'Mixed');
  expect(await text(page)).toBe(before);
});
