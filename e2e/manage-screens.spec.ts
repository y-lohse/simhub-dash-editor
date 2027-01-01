import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, keys, open } from './canvas';
import { fileRow, screenNames, screenRow, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/ScreenList', import.meta.url));

expectNoConsoleErrors();

async function choose(page: Page, name: string, action: string) {
  await screenRow(page, name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: action, exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

test('add and rename a screen, duplicate Race and undo deleting the copy', async ({ page }) => {
  await open(page, fixture);
  const names = screenNames(page, 'ScreenList');
  await page.getByRole('button', { name: 'Add a screen to ScreenList', exact: true }).click();
  const added = screenRow(page, 'Screen 4');
  await expect(added).toHaveAttribute('aria-selected', 'true');
  await added.press('F2');
  const name = page.getByRole('textbox', { name: 'Name of Screen 4' });
  await name.fill('Stint');
  await name.press('Enter');
  await expect(screenRow(page, 'Stint')).toHaveAttribute('aria-selected', 'true');
  await choose(page, 'Race', 'Duplicate');
  const afterCopy = ['Race', 'Race 2', 'Pits', 'Back', 'Stint'];
  await expect(names).toHaveText(afterCopy);
  const copy = screenRow(page, 'Race 2');
  await expect(copy).toHaveAttribute('aria-selected', 'true');
  const before = await exported(page, 'ScreenList.djson');
  await choose(page, 'Race 2', 'Delete');
  await expect(names).toHaveText(['Race', 'Pits', 'Back', 'Stint']);
  await expect(screenRow(page, 'Pits')).toHaveAttribute('aria-selected', 'true');
  await keys(page, 'Control+z');
  await expect(names).toHaveText(afterCopy);
  await expect(copy).toHaveAttribute('aria-selected', 'true');
  await expect(treeItem(page, 'TextItem', 'clock')).toBeVisible();
  await expect(
    page.getByLabel('Background screen', { exact: true }).locator('option:checked'),
  ).toHaveText('Back');
  expect(await exported(page, 'ScreenList.djson')).toBe(before);
});

test('dragging a screen reorders the list and keeps its item selected', async ({ page }) => {
  await open(page, fixture);
  const clock = treeItem(page, 'TextItem', 'clock');
  await clock.click();
  const race = screenRow(page, 'Race');
  // Delete in the screen tree must not reach the canvas selection.
  await fileRow(page, 'Inner').focus();
  await keys(page, 'Delete', 'Backspace');
  await race.press('Delete');
  await expect(clock).toHaveAttribute('aria-selected', 'true');

  const from = await race.boundingBox();
  const to = await screenRow(page, 'Back').boundingBox();
  if (!from || !to) throw new Error('Screens not in view');
  const y = to.y + to.height * 0.75;
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  // The browser asks about a drop on the second move over the target.
  await page.mouse.move(to.x + 40, y);
  await page.mouse.move(to.x + 41, y);
  await page.mouse.up();
  await expect(screenNames(page, 'ScreenList')).toHaveText(['Pits', 'Back', 'Race']);
  await expect(race).toHaveAttribute('aria-selected', 'true');
  await expect(clock).toHaveAttribute('aria-selected', 'true');
});
