import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openTestValues, screenRow, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/ScreenSwitching', import.meta.url));

/** The red channel at the centre of the screen canvas: each screen fills it with its own red. */
const centreRed = async (page: Page) =>
  Number(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return -1;
      const pixel = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
      return pixel.data[0];
    })()`),
  );

const RED = { Race: 0xff, Garage: 0x20, Broken: 0xc0 };

async function expectShown(page: Page, name: keyof typeof RED) {
  await expect(screenRow(page, name)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Item tree' }).getByRole('heading')).toHaveText(
    `Items on ${name}`,
  );
  await expect.poll(() => centreRed(page)).toBe(RED[name]);
}

/** Turns the in-game screens off: SimHub then shows the idle one, "Garage". */
const lapInvalidated = (page: Page) =>
  page
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');

/** Lets the live loop compute a few times: what it would change has then changed. */
const someFrames = (page: Page) =>
  page.evaluate(`new Promise((resolve) => {
    let left = 10;
    const next = () => (left-- > 0 ? requestAnimationFrame(next) : resolve());
    next();
  })`);

/** Changes the game from the keyboard, then waits long enough for the canvas to have followed. */
async function gameMovesOn(page: Page) {
  await lapInvalidated(page).focus();
  await page.keyboard.press('Space');
  await expect(lapInvalidated(page)).toBeChecked();
  await someFrames(page);
}

expectNoConsoleErrors();

test('the screen follows the game, but not while the user is busy', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expectShown(page, 'Race');
  await openTestValues(page);
  await lapInvalidated(page).check();
  await expectShown(page, 'Garage');
  // Items of the screen the game shows are the ones selected.
  await page.getByRole('tab', { name: 'Properties' }).click();
  await treeItem(page, 'RectangleItem', 'Garage box').click();
  await expect(treeItem(page, 'RectangleItem', 'Garage box')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await openTestValues(page);
  await lapInvalidated(page).uncheck();
  await expectShown(page, 'Race');

  // Not while the mouse button is down.
  const box = await page.getByRole('region', { name: 'Canvas' }).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await gameMovesOn(page);
  await expectShown(page, 'Race');
  await page.mouse.up();
  await expectShown(page, 'Garage');
  await lapInvalidated(page).uncheck();
  await expectShown(page, 'Race');

  // Nor during a native drag.
  await page.locator('body').dispatchEvent('dragstart');
  await gameMovesOn(page);
  await expectShown(page, 'Race');
  await page.locator('body').dispatchEvent('dragend');
  await expectShown(page, 'Garage');
  await lapInvalidated(page).uncheck();
  await expectShown(page, 'Race');

  // Nor while a field is being typed in.
  await screenRow(page, 'Race').press('F2');
  const field = page.getByRole('navigation', { name: 'Screens' }).getByRole('textbox');
  await expect(field).toBeFocused();
  // The game moves on by itself: this leaves the focus where it is.
  await lapInvalidated(page).dispatchEvent('click');
  await expect(lapInvalidated(page)).toBeChecked();
  await someFrames(page);
  await expect(field).toBeFocused();
  await expect.poll(() => centreRed(page)).toBe(RED.Race);
  await page.keyboard.press('Escape');
  await expectShown(page, 'Garage');
  await lapInvalidated(page).uncheck();
  await expectShown(page, 'Race');

  // A screen picked by hand stays until SimHub would show another one.
  await screenRow(page, 'Broken').click();
  await expectShown(page, 'Broken');
  await someFrames(page);
  await expectShown(page, 'Broken');
  await lapInvalidated(page).check();
  await expectShown(page, 'Garage');
});
