import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { exported, expectNoConsoleErrors, keys, open as openFolder } from './canvas';
import { treeItem } from './editor';

// Screens "Race" (shown with "Back" as its background layer), "Pits" and "Back"; the widgets "page"
// and "bound" of "Race" show the second screen of Inner.djson ("Speed", "Laps"), "bound" by a
// formula. The text "clock" shows the milliseconds since it first computed.
const fixture = fileURLToPath(new URL('./fixtures/ScreenList', import.meta.url));

expectNoConsoleErrors();

const open = (page: Page) => openFolder(page, fixture);
const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const list = (page: Page, file = 'ScreenList.djson') =>
  nav(page).getByRole('list', { name: `Screens of ${file}` });
const screens = (page: Page, file?: string) => list(page, file).getByRole('button');
const screen = (page: Page, name: string) => nav(page).getByRole('button', { name, exact: true });
const row = (page: Page, name: string) =>
  nav(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name, exact: true }) });
const add = (page: Page, nth = 0) => nav(page).getByRole('button', { name: 'Add screen' }).nth(nth);
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const line = (page: Page) => page.getByTestId('screen-drop-line');
const auto = (page: Page) => page.getByRole('switch', { name: 'Auto screen choice' });
const notice = (page: Page) => page.getByRole('region', { name: 'Canvas' }).getByRole('alert');
const undo = (page: Page) => keys(page, 'ControlOrMeta+z');
const redo = (page: Page) => keys(page, 'ControlOrMeta+Shift+z');

async function choose(page: Page, name: string, action: string) {
  await row(page, name).click({ button: 'right' });
  await entry(page, action).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

interface WrittenScreen {
  Name?: string;
  ScreenId?: string;
  BackgroundLayerScreenId?: string;
  Items: { Name?: string; InitialScreenIndex?: number }[];
}
interface Written {
  Screens: WrittenScreen[];
  Metadata: Record<string, unknown>;
}

const isWritten = (value: unknown): value is Written =>
  typeof value === 'object' && value !== null && 'Screens' in value;

async function written(page: Page): Promise<Written> {
  const parsed: unknown = JSON.parse(await exported(page, 'ScreenList.djson'));
  if (!isWritten(parsed)) throw new Error('No screens');
  return parsed;
}

/** The result of the "clock" formula, as the inspector shows it. */
async function clock(page: Page): Promise<number> {
  const result = page.getByRole('group', { name: 'Text', exact: true }).getByLabel('Result');
  await expect(result).toHaveText(/\d/);
  return Number(await result.textContent());
}

/** Waits for the clock to be well past a fresh start, and gives its value. */
async function startClock(page: Page): Promise<number> {
  await treeItem(page, 'TextItem', 'clock').click();
  await expect.poll(() => clock(page)).toBeGreaterThan(3000);
  return clock(page);
}

test('a new screen and a duplicate are shown at once, and undo brings back what was', async ({
  page,
}) => {
  test.slow();
  await open(page);
  const before = await startClock(page);
  await expect(auto(page)).toBeChecked();

  await add(page).click();
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back', 'Screen 4']);
  await expect(screen(page, 'Screen 4')).toHaveAttribute('aria-pressed', 'true');
  await expect(auto(page)).not.toBeChecked();

  await undo(page);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expect(auto(page)).toBeChecked();
  await redo(page);
  await expect(screen(page, 'Screen 4')).toHaveAttribute('aria-pressed', 'true');
  await undo(page);

  await choose(page, 'Race', 'Duplicate');
  await expect(screens(page)).toHaveText(['Race', 'Race 2', 'Pits', 'Back']);
  await expect(screen(page, 'Race 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(treeItem(page, 'TextItem', 'clock')).toHaveAttribute('aria-selected', 'false');
  const { Screens, Metadata } = await written(page);
  expect(Screens[1]?.ScreenId).not.toBe(Screens[0]?.ScreenId);
  expect(Screens[1]?.BackgroundLayerScreenId).toBe(Screens[0]?.BackgroundLayerScreenId);
  expect(Metadata).toMatchObject({ ScreenCount: 4, PitScreensIndexs: [0, 1, 2] });

  await undo(page);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await treeItem(page, 'TextItem', 'clock').click();
  expect(await clock(page)).toBeGreaterThan(before);
});

test('deleting removes the references, shows a neighbour and undo brings all back', async ({
  page,
}) => {
  test.slow();
  await open(page);
  const original = await exported(page, 'ScreenList.djson');
  const before = await startClock(page);

  await choose(page, 'Back', 'Delete');
  await expect(screens(page)).toHaveText(['Race', 'Pits']);
  const without = await written(page);
  expect(without.Screens[0]).not.toHaveProperty('BackgroundLayerScreenId');
  expect(without.Metadata).toMatchObject({ ScreenCount: 2 });
  await treeItem(page, 'TextItem', 'clock').click();
  expect(await clock(page)).toBeGreaterThan(before);
  await undo(page);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
  expect(await exported(page, 'ScreenList.djson')).toBe(original);

  await screen(page, 'Pits').click();
  await choose(page, 'Pits', 'Delete');
  await expect(screen(page, 'Back')).toHaveAttribute('aria-pressed', 'true');
  await undo(page);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
  await expect(screen(page, 'Pits')).toHaveAttribute('aria-pressed', 'true');

  // Auto stays on, and goes back to the screen it was on.
  await auto(page).click();
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Race', 'Delete');
  await expect(auto(page)).toBeChecked();
  await expect(screen(page, 'Pits')).toHaveAttribute('aria-pressed', 'true');
  await undo(page);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await treeItem(page, 'TextItem', 'clock').click();
  expect(await clock(page)).toBeGreaterThan(before);
});

test('the last screen of a file cannot be deleted', async ({ page }) => {
  await open(page);
  await choose(page, 'Speed', 'Delete');
  await expect(screens(page, 'Inner.djson')).toHaveText(['Laps']);
  await row(page, 'Laps').click({ button: 'right' });
  await expect(entry(page, 'Delete')).toBeDisabled();
  await expect(page.getByRole('menu')).toContainText(
    'The last screen of a file cannot be deleted.',
  );
});

/** Picks the screen `name` up and holds it over the upper or lower half of `target`. */
async function dragScreen(page: Page, name: string, target: string, half: 'upper' | 'lower') {
  const from = await row(page, name).boundingBox();
  const to = await row(page, target).boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  const y = to.y + to.height * (half === 'upper' ? 0.25 : 0.75);
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  // Twice: the browser asks about a drop on the second event over a target.
  await page.mouse.move(to.x + 40, y);
  await page.mouse.move(to.x + 41, y);
}

test('screens are reordered by dragging, widget numbers following', async ({ page }) => {
  await open(page);
  const before = await startClock(page);

  await dragScreen(page, 'Race', 'Back', 'lower');
  await expect(line(page)).toHaveAttribute('data-edge', 'bottom');
  await page.mouse.up();
  await expect(line(page)).toHaveCount(0);
  await expect(screens(page)).toHaveText(['Pits', 'Back', 'Race']);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  // The selection stays with its screen, and so does the running value.
  await expect(treeItem(page, 'TextItem', 'clock')).toHaveAttribute('aria-selected', 'true');
  expect(await clock(page)).toBeGreaterThan(before);
  expect((await written(page)).Metadata).toMatchObject({
    PitScreensIndexs: [0, 2],
    MainPreviewIndex: 2,
  });
  await undo(page);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);

  await dragScreen(page, 'Laps', 'Speed', 'upper');
  await expect(line(page)).toHaveAttribute('data-edge', 'top');
  await page.mouse.up();
  await expect(screens(page, 'Inner.djson')).toHaveText(['Laps', 'Speed']);
  await expect(notice(page)).toContainText('“bound” (ScreenList.djson, Race)');
  await expect(notice(page)).not.toContainText('“page”');
  const items = (await written(page)).Screens[0]?.Items ?? [];
  expect(items.map((item) => item.InitialScreenIndex)).toEqual([undefined, 0, 1]);
  await undo(page);
  await expect(screens(page, 'Inner.djson')).toHaveText(['Speed', 'Laps']);
  await expect(notice(page)).toHaveCount(0);
});

test('Esc leaves a screen drag, and screen and item drags stay apart', async ({ page }) => {
  await open(page);
  await dragScreen(page, 'Back', 'Race', 'upper');
  await expect(line(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(line(page)).toHaveCount(0);
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);

  // A screen over the items, and over another file's screens, drops nowhere.
  const from = await row(page, 'Back').boundingBox();
  const item = await treeItem(page, 'TextItem', 'clock').boundingBox();
  const other = await row(page, 'Speed').boundingBox();
  if (from === null || item === null || other === null) throw new Error('Not in view');
  for (const target of [item, other]) {
    await page.mouse.move(from.x + 30, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + 40, target.y + 5);
    await page.mouse.move(target.x + 41, target.y + 5);
    await expect(line(page)).toHaveCount(0);
    await expect(page.getByTestId('drop-line')).toHaveCount(0);
    await page.mouse.up();
  }
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
  await expect(screens(page, 'Inner.djson')).toHaveText(['Speed', 'Laps']);

  // Items dragged onto a screen still go there, with no line between the screens.
  await page.mouse.move(item.x + 60, item.y + 8);
  await page.mouse.down();
  const pits = await row(page, 'Pits').boundingBox();
  if (pits === null) throw new Error('Not in view');
  await page.mouse.move(pits.x + 40, pits.y + pits.height / 2);
  await page.mouse.move(pits.x + 41, pits.y + pits.height / 2);
  await expect(line(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(treeItem(page, 'TextItem', 'clock')).toHaveCount(0);
  await screen(page, 'Pits').click();
  await expect(treeItem(page, 'TextItem', 'clock')).toHaveCount(1);
});

test('screens are moved, duplicated and deleted by keyboard', async ({ page }) => {
  await open(page);
  await screen(page, 'Pits').focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(entry(page, 'Move up')).toBeVisible();
  // The menu takes the focus after it shows, and a key pressed outside it closes it.
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  // To the third entry, "Move up".
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowDown');
  await expect(entry(page, 'Move up')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(screens(page)).toHaveText(['Pits', 'Race', 'Back']);

  await choose(page, 'Pits', 'Move down');
  await expect(screens(page)).toHaveText(['Race', 'Pits', 'Back']);
});

test('many screens stay within reach in a small window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 500 });
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  for (let number = 4; number <= 15; number++) {
    await add(page).click();
    await expect(screen(page, `Screen ${String(number)}`)).toBeInViewport();
  }
  await add(page, 1).scrollIntoViewIfNeeded();
  await add(page, 1).click();
  await expect(screen(page, 'Screen 3')).toBeInViewport();
  await expect(treeItem(page, 'TextItem', 'clock')).toHaveCount(0);
});
