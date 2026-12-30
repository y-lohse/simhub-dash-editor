import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, expectNoConsoleErrors, frame, keys, open } from './canvas';
import { toggle, fileRow, fileName, screenRow, treeItem } from './editor';

// Lamp.djson, whose screen is on for the value 2, shown as "one" (passed 1), "two" (passed 2) and
// "plain" (passed 2, without screen roles and activation).
const fixture = fileURLToPath(new URL('./fixtures/ScreenSettingsCopies', import.meta.url));

expectNoConsoleErrors();
test.slow();

const path = (page: Page) => page.getByRole('navigation', { name: 'Opened widget' });
const settings = (page: Page) => page.getByRole('region', { name: 'Screen settings' });
const status = (page: Page) => settings(page).getByRole('status', { name: 'Screen status' });
const arrange = (page: Page) => page.getByRole('button', { name: 'Align left' });

async function openCopy(page: Page, name: string, x: number) {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  const scale = box.width / 800;
  await page.mouse.dblclick(box.x + x * scale, box.y + 70 * scale);
  await expect(path(page)).toContainText(name);
  await expect(treeItem(page, 'RectangleItem', 'bulb')).toBeVisible();
}

test('the screen settings of an opened copy say what that copy computes', async ({ page }) => {
  await open(page, fixture);

  await openCopy(page, 'two', 400);
  await expect(status(page)).toHaveText('On now: yes.');
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);

  // Going back selected the item; clear it before opening another copy.
  await keys(page, 'Escape');
  await openCopy(page, 'one', 120);
  await expect(status(page)).toHaveText('On now: no.');
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);

  await keys(page, 'Escape');
  await openCopy(page, 'plain', 680);
  await expect(status(page)).toHaveText('On now: yes.');
  await expect(settings(page)).toContainText('The widget item opened here ignores roles');
});

test('picking a widget in the list takes the arrange buttons away', async ({ page }) => {
  await open(page, fixture);
  await openCopy(page, 'two', 400);
  await treeItem(page, 'RectangleItem', 'bulb').click();
  await expect(arrange(page)).toBeVisible();

  await fileName(page, 'Lamp').click();
  const widgetSettings = page.getByRole('region', { name: 'Widget settings' });
  await expect(widgetSettings).toBeVisible();
  await expect(settings(page)).toHaveCount(0);
  await expect(arrange(page)).toHaveCount(0);

  await screenRow(page, 'Lit').click();
  await expect(widgetSettings).toHaveCount(0);
  await expect(status(page)).toHaveText('On now: yes.');
  await expect(arrange(page)).toHaveCount(0);
  // The selection under the settings goes first, then the widget, whose settings these are.
  await keys(page, 'Escape');
  await expect(treeItem(page, 'RectangleItem', 'bulb')).toHaveAttribute('aria-selected', 'false');
  await expect(settings(page)).toBeVisible();
  await expect(path(page)).toContainText('two');
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
});

test('a single screen unfolds with its role and formula marks only on the screen', async ({
  page,
}) => {
  await open(page, fixture);
  const lamp = fileRow(page, 'Lamp');
  await expect(lamp).toHaveAttribute('aria-expanded', 'false');
  await expect(lamp).not.toContainText(/Driving|Idle|ƒ/);
  await expect(lamp).toHaveAccessibleDescription('Widget');
  await toggle(lamp);
  const lit = screenRow(page, 'Lit');
  await expect(lit).toContainText('Driving · Idle · ƒ');
  await expect(lit).toHaveAccessibleDescription('Shows when: Driving, Idle, has an on/off formula');
});
