import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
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

const screens = (page: Page) =>
  page.getByRole('list', { name: 'Screens of ScreenSwitching.djson' });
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

/** The screen the list marks as Auto's choice. */
async function expectAutoMark(page: Page, name: keyof typeof RED) {
  await expect(screens(page).getByRole('listitem').filter({ hasText: 'Auto' })).toHaveCount(1);
  await expect(screens(page).getByRole('listitem').filter({ hasText: 'Auto' })).toContainText(name);
}

async function chooseGameState(page: Page, label: 'Driving' | 'In pits' | 'Idle') {
  await gameState(page).getByText(label, { exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
});

test('Auto shows the screen of the game state, driving by default', async ({ page }) => {
  await expect(gameState(page).getByRole('switch', { name: 'Auto screen choice' })).toBeChecked();
  await expect(gameState(page).getByRole('radio', { name: 'Driving' })).toBeChecked();
  await expectShown(page, 'Race');
  await expectAutoMark(page, 'Race');

  await chooseGameState(page, 'In pits');
  await expectShown(page, 'Pit lane');
  await expectAutoMark(page, 'Pit lane');

  await chooseGameState(page, 'Idle');
  await expectShown(page, 'Garage');

  await chooseGameState(page, 'Driving');
  await expectShown(page, 'Race');
});

test('an input that turns a screen formula off moves Auto to another screen', async ({ page }) => {
  await expectShown(page, 'Race');
  await openTestValues(page);
  const lapInvalidated = page
    .getByRole('complementary', { name: 'Properties and test values' })
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');
  await lapInvalidated.check();
  // No in-game screen is left on, so SimHub falls back to the idle screen.
  await expectShown(page, 'Garage');
  await expectAutoMark(page, 'Garage');
  await lapInvalidated.uncheck();
  // With Race on again, the in-game role is back and so is its screen.
  await expectShown(page, 'Race');
});

test('a screen picked by hand overrides Auto until Auto is back on', async ({ page }) => {
  await expectShown(page, 'Race');
  await screens(page).getByRole('button', { name: 'Garage', exact: true }).click();
  const auto = gameState(page).getByRole('switch', { name: 'Auto screen choice' });
  await expect(auto).not.toBeChecked();
  await expectShown(page, 'Garage');

  // Auto keeps choosing and the list keeps marking its choice.
  await chooseGameState(page, 'In pits');
  await expectShown(page, 'Garage');
  await expectAutoMark(page, 'Pit lane');

  await auto.check();
  await expectShown(page, 'Pit lane');
});

test('a screen formula that fails is listed with the screen name', async ({ page }) => {
  await openProblems(page);
  const problems = page.getByRole('region', { name: 'Screen formula problems' });
  await expect(problems.getByRole('listitem')).toHaveCount(1);
  await expect(problems.getByRole('listitem')).toContainText(
    'ScreenSwitching.djson › Broken › ScreenEnabledExpression: syntax error',
  );
});
