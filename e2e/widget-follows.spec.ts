import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, expectNoConsoleErrors, frame, open } from './canvas';
import { openTestValues } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/FollowingWidget', import.meta.url));

expectNoConsoleErrors();

const path = (page: Page) => page.getByRole('navigation', { name: 'Opened widget' });
const screen = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name, exact: true });
const shown = (page: Page, name: string) =>
  expect(screen(page, name)).toHaveAttribute('aria-pressed', 'true');

test('an opened widget follows its copy, and a screen picked in it stays until that changes', async ({
  page,
}) => {
  await open(page, fixture);
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(path(page)).toContainText('lamp');
  await shown(page, 'Clean');

  await openTestValues(page);
  const invalidated = page
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');
  await screen(page, 'Spare').click();
  await shown(page, 'Spare');
  // The copy shows another screen: the canvas follows it again, still in the widget.
  await invalidated.check();
  await shown(page, 'Dirty');
  await expect(path(page)).toContainText('lamp');

  // SimHub keeps "Dirty" when "Clean" is back on, so a picked screen stays, until a click.
  await screen(page, 'Spare').click();
  await invalidated.uncheck();
  await shown(page, 'Spare');
  await page.getByRole('group', { name: 'Game state' }).getByText('Driving').click();
  await shown(page, 'Dirty');
  await expect(path(page)).toContainText('lamp');
});
