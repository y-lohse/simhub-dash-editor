import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { at, exported, expectNoConsoleErrors, keys, open as openFolder } from './canvas';
import {
  expectCanvasFile,
  fileAction,
  fileName,
  fileRow,
  screenNames,
  toggle,
  items,
  openTestValues,
  screenNav,
  screensOf,
  treeItem,
} from './editor';

// See widget-canvas.spec.ts: "Race" and "Pits" of the dashboard Widgets, Outer.djson with the screens
// "Open" and "Closed", and widgets with one screen: Dial.djson ("Dial"), Hidden.djson ("Secret") and
// Spare.djson ("Lonely"), which no item shows.
const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

expectNoConsoleErrors();
test.slow();

test.beforeEach(async ({ page }) => {
  await openFolder(page, fixture);
});

const screen = (page: Page, file: string, name: string) =>
  screensOf(page, file).getByRole('treeitem', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const dashboardSettings = (page: Page) => region(page, 'Dashboard settings');
const widgetSettings = (page: Page) => region(page, 'Widget settings');
const screenSettings = (page: Page) => region(page, 'Screen settings');
const itemsOn = (page: Page, name: string) =>
  expect(page.getByRole('heading', { name: `Items on ${name}`, exact: true })).toBeVisible();
const undo = async (page: Page) => {
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'ControlOrMeta+z');
};

/** The names of the rows that the canvas shows, and of those whose settings Properties shows. */
async function expectRows(page: Page, { canvas, settings }: { canvas: string; settings: string }) {
  await expect(screenNav(page).locator('[aria-selected="true"]')).toHaveAttribute(
    'aria-label',
    canvas,
  );
  await expect(screenNav(page).locator('[aria-current="true"]')).toHaveAttribute(
    'aria-label',
    settings,
  );
}

test('folding changes neither canvas nor settings; showing a screen unfolds its file', async ({
  page,
}) => {
  const dashboard = fileRow(page, 'Widgets');
  const outer = fileRow(page, 'Outer');
  await expect(screenNav(page).getByRole('treeitem', { level: 1 })).toHaveCount(5);
  await expect(screenNav(page).getByRole('treeitem', { expanded: false })).toHaveCount(4);
  await expect(screenNames(page, 'Widgets')).toHaveText(['Race', 'Pits']);
  await expect(dashboard.getByRole('img', { name: 'Dashboard' })).toBeVisible();
  await expect(outer.getByRole('img', { name: 'Widget' })).toHaveText('❖');
  await toggle(outer);
  await expect(screenNames(page, 'Outer')).toHaveText(['Open', 'Closed']);
  await toggle(outer);
  await expect(screensOf(page, 'Outer')).toHaveCount(0);
  await expectRows(page, { canvas: 'Race', settings: 'Race' });
  await toggle(dashboard);
  await expect(screenSettings(page).getByRole('heading', { name: 'Race' })).toBeVisible();
  await itemsOn(page, 'Race');
  await fileName(page, 'Outer').click();
  await expectRows(page, { canvas: 'Open', settings: 'Outer' });
  await expect(outer).toHaveAttribute('aria-expanded', 'true');
  await expect(dashboard).toHaveAttribute('aria-expanded', 'false');
  await toggle(outer);
  await expect(screensOf(page, 'Outer')).toHaveCount(0);
  await expect(
    widgetSettings(page).getByRole('heading', { name: 'Outer', exact: true }),
  ).toBeVisible();
});

test('arrows move and fold without opening; Enter opens and F2 renames', async ({ page }) => {
  const dashboard = fileRow(page, 'Widgets');
  const dial = fileRow(page, 'Dial');
  await dashboard.focus();
  await keys(page, 'ArrowRight');
  await expect(screen(page, 'Widgets', 'Race')).toBeFocused();
  await keys(page, 'ArrowDown', 'ArrowDown');
  await expect(dial).toBeFocused();
  await keys(page, 'ArrowRight', 'ArrowRight');
  await expect(screen(page, 'Dial', 'Dial')).toBeFocused();
  await keys(page, 'ArrowLeft', 'ArrowLeft');
  await expect(dial).toBeFocused();
  await expect(dial).toHaveAttribute('aria-expanded', 'false');
  await keys(page, 'ArrowUp');
  await expect(screen(page, 'Widgets', 'Pits')).toBeFocused();
  await expectRows(page, { canvas: 'Race', settings: 'Race' });
  await keys(page, 'Enter');
  await expectRows(page, { canvas: 'Pits', settings: 'Pits' });
  await keys(page, 'F2');
  await expect(page.getByRole('textbox', { name: 'Name of Pits' })).toBeFocused();
});

test('Delete on a row leaves the item selected on the canvas', async ({ page }) => {
  const item = treeItem(page, 'WidgetItem', 'left');
  await item.click();
  await expect(item).toHaveAttribute('aria-selected', 'true');
  await fileRow(page, 'Dial').focus();
  await keys(page, 'Delete', 'Backspace');
  await screen(page, 'Widgets', 'Race').focus();
  await keys(page, 'Delete');
  // The item is still there to be copied; the copy's name begins with its own.
  await keys(page, 'ControlOrMeta+d');
  await expect(item).toHaveCount(2);
});

test('adding, undoing and deleting keep a widget and its only screen separate', async ({
  page,
}) => {
  await fileName(page, 'Spare').click();
  await expectCanvasFile(page, 'Spare');
  await itemsOn(page, 'Spare');
  await expectRows(page, { canvas: 'Lonely', settings: 'Spare' });
  await fileAction(page, 'Spare', 'Add screen');
  await expect(screenNames(page, 'Spare')).toHaveText(['Lonely', 'Screen 2']);
  await itemsOn(page, 'Screen 2');
  await expectRows(page, { canvas: 'Screen 2', settings: 'Screen 2' });
  await expect(fileRow(page, 'Spare')).toBeFocused();

  // From the row, which had the focus.
  await keys(page, 'ControlOrMeta+z');
  await expect(screenNames(page, 'Spare')).toHaveText(['Lonely']);
  await itemsOn(page, 'Spare');
  await expectRows(page, { canvas: 'Lonely', settings: 'Lonely' });
  await expect(fileRow(page, 'Spare')).toBeFocused();
  await keys(page, 'ControlOrMeta+Shift+z');
  await expect(screenNames(page, 'Spare')).toHaveText(['Lonely', 'Screen 2']);

  await screen(page, 'Spare', 'Lonely').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(screenNames(page, 'Spare')).toHaveText(['Screen 2']);
  await expect(fileRow(page, 'Spare')).toBeFocused();
  await itemsOn(page, 'Spare');
  // The row still renames the widget.
  await keys(page, 'F2');
  await expect(page.getByRole('textbox', { name: 'Name of Spare' })).toBeFocused();
});

test('the only screen of a widget can be duplicated from its row', async ({ page }) => {
  await toggle(fileRow(page, 'Spare'));
  await screen(page, 'Spare', 'Lonely').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
  await expect(screenNames(page, 'Spare')).toHaveText(['Lonely', 'Lonely 2']);
  await itemsOn(page, 'Lonely 2');
  await undo(page);
  await expect(screenNames(page, 'Spare')).toHaveText(['Lonely']);
});

test('the dashboard’s row opens its settings, with an item selected too', async ({ page }) => {
  // With nothing selected, those of the shown screen, and no button to others.
  await expect(screenSettings(page).getByRole('heading', { name: 'Race' })).toBeVisible();
  await expectRows(page, { canvas: 'Race', settings: 'Race' });
  await expect(page.getByRole('button', { name: /settings/i })).toHaveCount(0);

  const item = treeItem(page, 'WidgetItem', 'left');
  await item.click();
  await expect(page.getByLabel('Inspected item')).toBeVisible();
  // No row has the settings that Properties shows.
  await expect(screenNav(page).locator('[aria-current="true"]')).toHaveCount(0);

  await fileName(page, 'Widgets').click();
  await expect(dashboardSettings(page).getByRole('heading', { name: 'Widgets' })).toBeVisible();
  await expect(dashboardSettings(page)).not.toContainText('Dashboard · Widgets.djson');
  await expect(page.getByLabel('Inspected item')).toHaveCount(0);
  await expect(screenSettings(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /settings/i })).toHaveCount(0);
  // The canvas stays where it is.
  await expectRows(page, { canvas: 'Race', settings: 'Widgets' });
  await expect(item).toHaveAttribute('aria-selected', 'true');

  // One Esc, one level: the selection under the settings, then the settings.
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Escape');
  await expect(item).toHaveAttribute('aria-selected', 'false');
  await expect(dashboardSettings(page)).toBeVisible();
  await keys(page, 'Escape');
  await expect(dashboardSettings(page)).toHaveCount(0);
  await expectRows(page, { canvas: 'Race', settings: 'Race' });
});

test('the dashboard’s row is what Properties is opened for, unlike a screen’s', async ({
  page,
}) => {
  const tab = page.getByRole('tab', { name: 'Test values' });
  await tab.click();
  await screen(page, 'Widgets', 'Pits').click();
  await itemsOn(page, 'Pits');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await fileName(page, 'Widgets').click();
  await expect(tab).toHaveAttribute('aria-selected', 'false');
  await expect(dashboardSettings(page)).toBeVisible();
});

test('a widget with several screens has settings of its own, apart from its screens’', async ({
  page,
}) => {
  await screen(page, 'Widgets', 'Pits').click();
  await itemsOn(page, 'Pits');
  await fileName(page, 'Outer').click();
  await expectCanvasFile(page, 'Outer');
  await expect(
    widgetSettings(page).getByRole('heading', { name: 'Outer', exact: true }),
  ).toBeVisible();
  await expect(widgetSettings(page)).not.toContainText('Outer.djson');
  await expect(screenSettings(page)).toHaveCount(0);
  await expectRows(page, { canvas: 'Open', settings: 'Outer' });

  // Its canvas is kept when it is there already.
  await screen(page, 'Outer', 'Closed').click();
  await expect(widgetSettings(page)).toHaveCount(0);
  await expectRows(page, { canvas: 'Closed', settings: 'Closed' });
  await fileName(page, 'Outer').click();
  await expect(widgetSettings(page)).toBeVisible();
  await expectRows(page, { canvas: 'Closed', settings: 'Outer' });

  // The settings are still that file's: one Esc for them, another for the widget.
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Escape');
  await expectRows(page, { canvas: 'Closed', settings: 'Closed' });
  await expectCanvasFile(page, 'Outer');

  // The dashboard's row goes back to the screen the widget was opened from.
  await fileName(page, 'Widgets').click();
  await expectCanvasFile(page, 'Widgets');
  await expect(dashboardSettings(page)).toBeVisible();
  await expectRows(page, { canvas: 'Race', settings: 'Widgets' });
});

test('the dashboard’s row goes back to a screen neither first nor the game’s', async ({ page }) => {
  // "Pits" has no item of its own to open.
  await treeItem(page, 'WidgetItem', 'left').click();
  await keys(page, 'ControlOrMeta+c');
  await screen(page, 'Widgets', 'Pits').click();
  await itemsOn(page, 'Pits');
  await keys(page, 'ControlOrMeta+v');
  await expect(treeItem(page, 'WidgetItem', 'left')).toHaveCount(1);
  await page.mouse.dblclick(...(await at(page, 70, 70)));
  await expectCanvasFile(page, 'Dial');

  await fileName(page, 'Widgets').click();
  await expectCanvasFile(page, 'Widgets');
  await expectRows(page, { canvas: 'Pits', settings: 'Widgets' });
});

test('a widget with one screen opens its own settings and each row names its own target', async ({
  page,
}) => {
  await fileName(page, 'Spare').click();
  await expect(
    widgetSettings(page).getByRole('heading', { name: 'Spare', exact: true }),
  ).toBeVisible();
  await expect(screenSettings(page)).toHaveCount(0);
  const widget = widgetSettings(page).getByRole('textbox', { name: 'Name', exact: true });
  const only = screenSettings(page).getByRole('textbox', { name: 'Name', exact: true });
  await expect(widget).toHaveValue('Spare');
  await fileRow(page, 'Spare').press('F2');
  const field = page.getByRole('textbox', { name: 'Name of Spare', exact: true });
  await expect(field).toBeFocused();
  await field.fill('Extra');
  await field.press('Enter');
  await expect(fileRow(page, 'Extra')).toBeFocused();
  await expect(widget).toHaveValue('Extra');
  await screen(page, 'Extra', 'Lonely').click();
  await expect(widgetSettings(page)).toHaveCount(0);
  await expect(only).toHaveValue('Lonely');

  await only.fill('   ');
  await expect(screenSettings(page)).toContainText('A screen needs a name.');
  await only.fill('Alone');
  await only.press('Enter');
  // Over the items, the widget's name still.
  await itemsOn(page, 'Extra');
  await expect(fileRow(page, 'Extra')).toBeVisible();
  expect(await exported(page, 'Extra.djson')).toContain('"Name":"Alone"');
  await undo(page);
  await expect(only).toHaveValue('Lonely');
  await expect(fileRow(page, 'Extra')).toBeVisible();
  await undo(page);
  await expect(fileRow(page, 'Spare')).toBeVisible();
});

test('holding items over a folded widget reveals its screens without opening it', async ({
  page,
}) => {
  const outer = fileRow(page, 'Outer');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect(outer).toBeInViewport({ ratio: 1 });
  const from = await items(page).getByText('left', { exact: true }).boundingBox();
  const to = await outer.boundingBox();
  if (!from || !to) throw new Error('Not in view');
  await page.mouse.move(from.x + 5, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + to.height / 2);
  await page.mouse.move(to.x + 21, to.y + to.height / 2);
  await expect(screenNames(page, 'Outer')).toHaveText(['Open', 'Closed']);
  await expectCanvasFile(page, 'Widgets');
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test('items dropped on the row of a widget go to its only screen', async ({ page }) => {
  await fileRow(page, 'Spare').scrollIntoViewIfNeeded();
  const from = await items(page).getByText('left', { exact: true }).boundingBox();
  const to = await fileRow(page, 'Spare').boundingBox();
  if (from === null || to === null) throw new Error('Not in view');
  await page.mouse.move(from.x + 5, from.y + from.height / 2);
  await page.mouse.down();
  // Twice: the browser asks about a drop on the second event over a target.
  await page.mouse.move(to.x + 20, to.y + to.height / 2);
  await page.mouse.move(to.x + 21, to.y + to.height / 2);
  await page.mouse.up();
  await expect(treeItem(page, 'WidgetItem', 'left')).toHaveCount(0);
  await fileName(page, 'Spare').click();
  await itemsOn(page, 'Spare');
  await expect(treeItem(page, 'WidgetItem', 'left')).toHaveCount(1);
});

test('the settings follow the canvas until one is changed, then stay with their screen', async ({
  page,
}) => {
  await expect(screenSettings(page).getByRole('heading', { name: 'Race' })).toBeVisible();
  await screenSettings(page).getByRole('button', { name: 'Add formula to on/off formula' }).click();
  const editor = region(page, 'Formula editor');
  await expect(editor.getByRole('textbox', { name: 'Formula text' })).toBeFocused();
  await page.keyboard.insertText('if([LapInvalidated], 0, 1)');
  await expect(screenSettings(page).getByLabel('Result')).toHaveText('1');
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Escape');
  await expect(editor).toHaveCount(0);

  // With Race off, Pits is the only screen left.
  const invalid = page
    .getByRole('tabpanel', { name: 'Test values' })
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch');
  await openTestValues(page);
  await invalid.check();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expectRows(page, { canvas: 'Pits', settings: 'Pits' });
  await expect(screenSettings(page).getByRole('heading', { name: 'Pits' })).toBeVisible();

  await screenSettings(page).getByRole('checkbox', { name: 'Idle' }).check();
  await openTestValues(page);
  await invalid.uncheck();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expectRows(page, { canvas: 'Race', settings: 'Pits' });
  await expect(screenSettings(page)).toContainText('The canvas shows “Race”.');
});

test('a formula of the shown screen can be opened with nothing picked', async ({ page }) => {
  await screenSettings(page).getByRole('button', { name: 'Add formula to on/off formula' }).click();
  const editor = region(page, 'Formula editor');
  await expect(editor).toContainText('Race · On/off formula');
  await expect(editor.getByRole('textbox', { name: 'Formula text' })).toBeFocused();
  await page.keyboard.type('1');
  await expect(screen(page, 'Widgets', 'Race')).toHaveAccessibleDescription(/on\/off formula/);
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Escape');
  await expect(editor).toHaveCount(0);
  await expect(screenSettings(page).getByRole('heading', { name: 'Race' })).toBeVisible();
  await undo(page);
  await expect(screen(page, 'Widgets', 'Race')).not.toHaveAccessibleDescription(/on\/off formula/);
});

test('the menu of a row is the same by right-click, by its button and by keyboard', async ({
  page,
}) => {
  const entries = page.getByRole('menu').getByRole('menuitem');
  const button = (name: string) =>
    screenNav(page).getByRole('button', { name: `Actions for ${name}`, exact: true });
  const closed = async () => {
    await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
    await keys(page, 'Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  const own = [/^Rename/, 'Duplicate', 'Delete', 'Add screen'];
  for (const [name, expected] of [
    ['Spare', own],
    ['Outer', own],
    ['Widgets', ['Add screen']],
  ] as const) {
    await button(name).click();
    await expect(entries).toHaveText([...expected]);
    await closed();
    await fileName(page, name).click({ button: 'right' });
    await expect(entries).toHaveText([...expected]);
    await closed();
    await fileRow(page, name).focus();
    await keys(page, 'Shift+F10');
    await expect(entries).toHaveText([...expected]);
    await closed();
  }
});

test('long names stay within a narrow panel, with their buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  const long = 'A widget with quite a long name AndSomeOfItWithoutAnySpacesToBreakAt';
  await fileRow(page, 'Spare').press('F2');
  const field = page.getByRole('textbox', { name: 'Name of Spare', exact: true });
  await field.fill(long);
  await field.press('Enter');
  await expect(fileRow(page, long)).toBeFocused();
  const edge = page.getByRole('separator', { name: 'Resize screens and items' });
  for (const width of ['240', '220', '200']) {
    await edge.press('ArrowLeft');
    await expect(edge).toHaveAttribute('aria-valuenow', width);
  }
  const overflow = () =>
    page.evaluate<number>(`(() => {
      const list = document.querySelector('nav[aria-label="Screens"]');
      return list.scrollWidth - list.clientWidth;
    })()`);
  expect(await overflow()).toBe(0);
  const button = screenNav(page).getByRole('button', { name: `Actions for ${long}` });
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ ratio: 1 });
});
