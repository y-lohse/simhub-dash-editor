import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, keys } from './canvas';
import { openProblems, openTestValues } from './editor';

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

const RED = { Race: 0xff, 'Pit lane': 0x80, Garage: 0x20, Broken: 0xc0 };

const screens = (page: Page) => page.getByRole('list', { name: 'Screens of ScreenSwitching' });
const gameState = (page: Page) => page.getByRole('group', { name: 'Game state' });

async function expectShown(page: Page, name: keyof typeof RED) {
  await expect(screens(page).getByRole('button', { name, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Item tree' }).getByRole('heading')).toHaveText(
    `Items on ${name}`,
  );
  await expect.poll(() => centreRed(page)).toBe(RED[name]);
}

async function chooseGameState(page: Page, label: 'Driving' | 'In pits' | 'Idle') {
  await gameState(page).getByText(label, { exact: true }).click();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const screen = (page: Page, name: string) => nav(page).getByRole('button', { name, exact: true });
const radio = (page: Page, name: 'Driving' | 'In pits' | 'Idle') =>
  gameState(page).getByRole('radio', { name });
const lapInvalidated = (page: Page) =>
  page
    .getByRole('complementary', { name: 'Properties and test values' })
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');
const undo = (page: Page) => keys(page, 'ControlOrMeta+z');

/** Lets the live loop compute a few times: what it would change has then changed. */
const someFrames = (page: Page) =>
  page.evaluate(`new Promise((resolve) => {
    let left = 10;
    const next = () => (left-- > 0 ? requestAnimationFrame(next) : resolve());
    next();
  })`);

/** Holds the main button down on an empty part of the canvas. */
async function press(page: Page) {
  const box = await page.getByRole('region', { name: 'Canvas' }).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
}

async function menu(page: Page, name: string, entry: string) {
  await screen(page, name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: entry, exact: true }).click();
}

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
});

test('the canvas shows the screen of the game state, driving by default', async ({ page }) => {
  await expect(radio(page, 'Driving')).toBeChecked();
  await expectShown(page, 'Race');
  await expect(page.getByRole('banner')).not.toContainText('Auto');
  await expect(nav(page)).not.toContainText('Auto');

  await chooseGameState(page, 'In pits');
  await expectShown(page, 'Pit lane');
  await chooseGameState(page, 'Idle');
  await expectShown(page, 'Garage');
  await chooseGameState(page, 'Driving');
  await expectShown(page, 'Race');
});

test('an input that turns a screen formula off moves the canvas', async ({ page }) => {
  await expectShown(page, 'Race');
  await openTestValues(page);
  await lapInvalidated(page).check();
  // No in-game screen is left on, so SimHub falls back to the idle screen.
  await expectShown(page, 'Garage');
  await lapInvalidated(page).uncheck();
  // With Race on again, the in-game role is back and so is its screen.
  await expectShown(page, 'Race');
});

test('a screen picked by hand stays until SimHub would show another one', async ({ page }) => {
  await expectShown(page, 'Race');
  await screen(page, 'Broken').click();
  await expectShown(page, 'Broken');

  // Moving, deleting and undoing are not the game, even when SimHub's own screen goes.
  await menu(page, 'Broken', 'Move up');
  await expect(screens(page).getByRole('button').nth(2)).toHaveText('Broken');
  await menu(page, 'Race', 'Move down');
  await expect(screens(page).getByRole('button').nth(1)).toHaveText('Race');
  await menu(page, 'Race', 'Delete');
  await expect(screen(page, 'Race')).toHaveCount(0);
  await someFrames(page);
  await expectShown(page, 'Broken');
  await undo(page);
  await expect(screen(page, 'Race')).toHaveCount(1);
  await someFrames(page);
  await expectShown(page, 'Broken');

  await openTestValues(page);
  await lapInvalidated(page).check();
  await expectShown(page, 'Garage');
  // It follows the game again.
  await lapInvalidated(page).uncheck();
  await expectShown(page, 'Race');
});

test('an added screen stays while the game does', async ({ page }) => {
  await expectShown(page, 'Race');
  await nav(page)
    .getByRole('button', { name: /^Add a screen to / })
    .click();
  await expect(screen(page, 'Screen 5')).toHaveAttribute('aria-pressed', 'true');
  await someFrames(page);
  await expect(screen(page, 'Screen 5')).toHaveAttribute('aria-pressed', 'true');
  await chooseGameState(page, 'Idle');
  await expectShown(page, 'Garage');
});

test('a click on the chosen game state goes back to the game, by key too', async ({ page }) => {
  await expectShown(page, 'Race');
  await screen(page, 'Garage').click();
  await expectShown(page, 'Garage');
  await chooseGameState(page, 'Driving');
  await expectShown(page, 'Race');

  await screen(page, 'Garage').click();
  await expectShown(page, 'Garage');
  await radio(page, 'Driving').focus();
  await page.keyboard.press('Space');
  await expectShown(page, 'Race');

  await screen(page, 'Garage').click();
  await radio(page, 'Driving').focus();
  await page.keyboard.press('ArrowRight');
  await expectShown(page, 'Pit lane');
});

test('the screen does not change while the mouse button is down', async ({ page }) => {
  await expectShown(page, 'Race');
  await press(page);
  await radio(page, 'Driving').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, 'In pits')).toBeChecked();
  await someFrames(page);
  await expectShown(page, 'Race');
  await page.mouse.up();
  await expectShown(page, 'Pit lane');

  // Nor a screen picked by hand, which is let go once the button is.
  await chooseGameState(page, 'Driving');
  await openTestValues(page);
  await screen(page, 'Broken').click();
  await expectShown(page, 'Broken');
  await press(page);
  await lapInvalidated(page).focus();
  await page.keyboard.press('Space');
  await expect(lapInvalidated(page)).toBeChecked();
  await someFrames(page);
  await expectShown(page, 'Broken');
  await page.mouse.up();
  await expectShown(page, 'Garage');
});

test('the screen does not change while a field is being typed in', async ({ page }) => {
  await expectShown(page, 'Race');
  await openTestValues(page);
  await screen(page, 'Race').press('F2');
  const field = nav(page).getByRole('textbox');
  await expect(field).toBeFocused();
  // The game moves on by itself: this leaves the focus where it is.
  await lapInvalidated(page).dispatchEvent('click');
  await expect(lapInvalidated(page)).toBeChecked();
  await someFrames(page);
  await expect(field).toBeFocused();
  await expect.poll(() => centreRed(page)).toBe(RED.Race);
  await page.keyboard.press('Escape');
  await expectShown(page, 'Garage');
});

test('the screen does not change during a native drag', async ({ page }) => {
  await expectShown(page, 'Race');
  await openTestValues(page);
  await page.locator('body').dispatchEvent('dragstart');
  await lapInvalidated(page).focus();
  await page.keyboard.press('Space');
  await someFrames(page);
  await expectShown(page, 'Race');
  await page.locator('body').dispatchEvent('dragend');
  await expectShown(page, 'Garage');
});

test('a screen formula that fails is listed with the screen name', async ({ page }) => {
  await openProblems(page);
  const problems = page.getByRole('region', { name: 'Screen formula problems' });
  await expect(problems.getByRole('listitem')).toHaveCount(1);
  await expect(problems.getByRole('listitem')).toContainText(
    'ScreenSwitching.djson › Broken › ScreenEnabledExpression: syntax error',
  );
});
