import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, expectNoConsoleErrors, frame, open } from './canvas';
import { screensOf, openTestValues, screenRow } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/FollowingWidget', import.meta.url));

expectNoConsoleErrors();

const shown = (page: Page, name: string) =>
  expect(screensOf(page, 'Lamp').getByRole('treeitem', { name, exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );

test('an opened widget follows its copy, and a screen picked in it stays until that changes', async ({
  page,
}) => {
  await open(page, fixture);
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await shown(page, 'Clean');

  await openTestValues(page);
  const invalidated = page
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');
  await screenRow(page, 'Spare').click();
  await shown(page, 'Spare');
  // The copy shows another screen: the canvas follows it again, still in the widget.
  await invalidated.check();
  await shown(page, 'Dirty');

  // SimHub keeps "Dirty" when "Clean" is back on, so a picked screen stays.
  await screenRow(page, 'Spare').click();
  await invalidated.uncheck();
  await frame(page);
  await frame(page);
  await shown(page, 'Spare');
});
