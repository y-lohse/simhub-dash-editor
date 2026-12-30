import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { exported, expectNoConsoleErrors, keys, open as openFolder } from './canvas';
import { fileRow, openTestValues, saved, treeItem } from './editor';

// "Race" (red box; driving and pits) and "Practice" (green box; driving and idle) over a black
// dashboard, "Frame" (blue bar on top) and "Pit warning" (yellow box in the middle), and the widget
// file Page.djson that no widget item shows.
const fixture = fileURLToPath(new URL('./fixtures/ScreenSettings', import.meta.url));

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await openFolder(page, fixture);
});

const RED = '255,0,0';
const GREEN = '0,255,0';
const BLUE = '0,0,255';
const YELLOW = '255,255,0';

/** The canvas colour at a point of the 800 × 480 base area. */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const scale = canvas.width / 800;
    const { data } = canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1);
    return [data[0], data[1], data[2]].join(',');
  })()`);
const centre = (page: Page) => colourAt(page, 400, 240);
const boxOnly = (page: Page) => colourAt(page, 220, 140);
const top = (page: Page) => colourAt(page, 400, 40);

const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const screen = (page: Page, name: string) => nav(page).getByRole('button', { name, exact: true });
const settings = (page: Page) => page.getByRole('region', { name: 'Screen settings' });
const dashboardSettings = (page: Page) => page.getByRole('region', { name: 'Dashboard settings' });
const field = (page: Page, name: string) => settings(page).getByLabel(name, { exact: true });
const result = (page: Page, name: string) =>
  settings(page).getByRole('group', { name }).getByLabel('Result');
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const undo = async (page: Page) => {
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'ControlOrMeta+z');
};

async function select(page: Page, name: string) {
  await screen(page, name).click();
  await expect(settings(page).getByRole('heading', { name, exact: true })).toBeVisible();
}

async function written(page: Page): Promise<{
  Screens: Record<string, unknown>[];
  Metadata: Record<string, unknown>;
}> {
  const text = await exported(page, 'ScreenSettings.djson');
  const parsed: unknown = JSON.parse(text);
  if (!isWritten(parsed)) throw new Error('Not a dashboard');
  return parsed;
}

const isWritten = (
  value: unknown,
): value is { Screens: Record<string, unknown>[]; Metadata: Record<string, unknown> } =>
  typeof value === 'object' && value !== null && 'Screens' in value && 'Metadata' in value;

test('a pit warning overlay with a formula shows over the screen, and undo takes it back', async ({
  page,
}) => {
  const original = await exported(page, 'ScreenSettings.djson');
  await expect.poll(() => centre(page)).toBe(RED);

  // Let a test input switch to Practice without closing the overlay's settings.
  await settings(page).getByRole('button', { name: 'Add formula to on/off formula' }).click();
  await expect(editor(page).getByRole('textbox', { name: 'Formula text' })).toBeFocused();
  await page.keyboard.insertText('if([LapInvalidated], 0, 1)');
  await expect(result(page, 'On/off formula')).toHaveText('1');

  await select(page, 'Pit warning');
  await field(page, 'Kind').selectOption({ label: 'Overlay' });
  await expect(settings(page)).toContainText('Empty: always shown.');
  await expect(field(page, 'Background')).toHaveCount(0);
  await expect(screen(page, 'Pit warning')).toHaveAccessibleDescription('Overlay screen');

  await settings(page).getByRole('button', { name: 'Add formula to trigger formula' }).click();
  const formula = editor(page).getByRole('textbox', { name: 'Formula text' });
  await formula.pressSequentially('[IsInPitLane]');
  await expect(result(page, 'Trigger formula')).toHaveText('0');
  await expect(settings(page).getByRole('status', { name: 'Screen status' })).toHaveCount(0);
  await expect(settings(page)).not.toContainText(/On now:|Showing now:|Not computed yet\./);

  await openTestValues(page);
  await page
    .getByRole('tabpanel', { name: 'Test values' })
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch')
    .check();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expect(screen(page, 'Practice')).toHaveAttribute('aria-pressed', 'true');
  await expect(settings(page)).toContainText('The canvas shows “Practice”.');
  await expect.poll(() => centre(page)).toBe(GREEN);
  await editor(page)
    .getByRole('switch', { name: 'DataCorePlugin.GameData.IsInPitLane', exact: true })
    .check();
  await expect(result(page, 'Trigger formula')).toHaveText('1');
  await expect.poll(() => centre(page)).toBe(YELLOW);
  await expect.poll(() => boxOnly(page)).toBe(GREEN);

  // One step for the typing, one for the kind, one for the formula on Race.
  await undo(page);
  await expect(settings(page)).toContainText('Empty: always shown.');
  await expect.poll(() => centre(page)).toBe(YELLOW);
  await undo(page);
  await expect(field(page, 'Kind')).toHaveValue('0');
  await expect.poll(() => centre(page)).toBe(GREEN);
  await undo(page);
  expect(await exported(page, 'ScreenSettings.djson')).toBe(original);
});

test('one background screen is shared by two screens', async ({ page }) => {
  await select(page, 'Race');
  await expect(settings(page)).toContainText('No background screen yet');
  await select(page, 'Frame');
  await field(page, 'Kind').selectOption({ label: 'Background' });
  await expect(settings(page)).toContainText('No screen uses it as its background screen yet');

  for (const name of ['Race', 'Practice']) {
    await select(page, name);
    await field(page, 'Background screen').selectOption({ label: 'Frame' });
    await expect(settings(page)).toContainText('background colour and image are not');
    await expect.poll(() => top(page)).toBe(BLUE);
  }
  await expect.poll(() => centre(page)).toBe(GREEN);
  await select(page, 'Frame');
  await expect(settings(page)).toContainText('Used as background screen by Race, Practice.');
  const { Screens } = await written(page);
  expect(Screens.map((each) => each['BackgroundLayerScreenId'])).toEqual([
    Screens[2]?.['ScreenId'],
    Screens[2]?.['ScreenId'],
    undefined,
    undefined,
  ]);

  await field(page, 'Kind').selectOption({ label: 'Normal' });
  const notice = page.getByRole('region', { name: 'Canvas' }).getByRole('alert');
  await expect(notice).toContainText(
    '“Frame” is no longer used by Race (as its background screen), Practice (as its background screen).',
  );
  await expect
    .poll(async () => (await written(page)).Screens[0])
    .not.toHaveProperty('BackgroundLayerScreenId');
  await undo(page);
  await expect(settings(page)).toContainText('Used as background screen by Race, Practice.');
  await expect(notice).toHaveCount(0);
});

test('editing roles and the on/off formula keeps the edited screen on the canvas', async ({
  page,
}) => {
  await expect.poll(() => centre(page)).toBe(RED);

  // The canvas followed the game; editing the screen's settings keeps it there.
  await settings(page).getByRole('checkbox', { name: 'Driving' }).uncheck();
  await expect(screen(page, 'Race')).toHaveAccessibleDescription('Shows when: Pits');
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => centre(page)).toBe(RED);
  expect((await written(page)).Metadata).toMatchObject({
    InGameScreensIndexs: [1],
    MainPreviewIndex: 1,
  });
  // A fresh canvas follows the edited roles, with no screen held.
  await saved(page);
  const reopened = await page.context().newPage();
  await reopened.goto('/');
  await expect(screen(reopened, 'Practice')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => centre(reopened)).toBe(GREEN);
  await expect(screen(reopened, 'Race')).toHaveAccessibleDescription('Shows when: Pits');
  await reopened.close();
  await undo(page);
  await expect(settings(page).getByRole('checkbox', { name: 'Driving' })).toBeChecked();

  await select(page, 'Practice');
  await settings(page).getByRole('button', { name: 'Add formula to on/off formula' }).click();
  await editor(page).getByRole('textbox', { name: 'Formula text' }).pressSequentially('0');
  await expect(result(page, 'On/off formula')).toHaveText('0');
  // Picked by hand it stays on the canvas.
  await expect.poll(() => centre(page)).toBe(GREEN);
  await expect(screen(page, 'Practice')).toHaveAccessibleDescription(
    'Shows when: Driving, Idle, has an on/off formula',
  );

  // A formula added and emptied again leaves nothing in the file.
  await editor(page).getByRole('textbox', { name: 'Formula text' }).focus();
  await keys(page, 'ControlOrMeta+a', 'Backspace');
  await expect(settings(page)).toContainText('No formula: always on.');
  expect((await written(page)).Screens[1]).not.toHaveProperty('ScreenEnabledExpression');
});

test('the screen settings give way to items, the dashboard and the buttons', async ({ page }) => {
  // Those of the shown screen, with nothing picked.
  await expect(settings(page).getByRole('heading', { name: 'Race', exact: true })).toBeVisible();
  await expect(dashboardSettings(page)).toHaveCount(0);

  await fileRow(page, 'ScreenSettings').click();
  await expect(dashboardSettings(page)).toBeVisible();
  await expect(settings(page)).toHaveCount(0);

  // A press on the canvas where there is no item, beside the rulers.
  await page.getByRole('region', { name: 'Canvas' }).click({ position: { x: 20, y: 20 } });
  await expect(settings(page).getByRole('heading', { name: 'Race', exact: true })).toBeVisible();
  await expect(dashboardSettings(page)).toHaveCount(0);

  await select(page, 'Race');
  await treeItem(page, 'RectangleItem', 'race box').click();
  await expect(page.getByLabel('Inspected item')).toBeVisible();
  await expect(settings(page)).toHaveCount(0);

  // The items stay selected under the screen's settings, and clicking one again shows it.
  await select(page, 'Race');
  await expect(page.getByLabel('Inspected item')).toHaveCount(0);
  await expect(treeItem(page, 'RectangleItem', 'race box')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await treeItem(page, 'RectangleItem', 'race box').click();
  await expect(page.getByLabel('Inspected item')).toBeVisible();
  await expect(settings(page)).toHaveCount(0);

  await select(page, 'Race');
  // With a tool of the floating bar picked, Esc puts the tool down first.
  const tool = page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: /^Rectangle/ });
  await keys(page, 'r');
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await keys(page, 'Escape');
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  await expect(settings(page)).toBeVisible();
  // Then the selection under the settings.
  await keys(page, 'Escape');
  await expect(treeItem(page, 'RectangleItem', 'race box')).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await expect(settings(page)).toBeVisible();

  await select(page, 'Race');
  await page.getByRole('tab', { name: 'Variables' }).click();
  await page.getByRole('button', { name: /^Add a variable to / }).click();
  await expect(page.getByRole('region', { name: 'Variable settings' })).toBeVisible();
  await expect(settings(page)).toHaveCount(0);
});

test('a widget file no item gives roles offers none', async ({ page }) => {
  await fileRow(page, 'Page').click();
  await expect(settings(page)).toContainText('No item showing this file does.');
  await expect(settings(page).getByRole('checkbox')).toHaveCount(0);
  for (const name of ['Kind', 'Background screen']) await expect(field(page, name)).toHaveCount(0);
  await expect(field(page, 'Background')).toBeVisible();
});
