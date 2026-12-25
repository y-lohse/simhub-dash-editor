import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { canvas, exported, expectNoConsoleErrors, frame, itemIn, keys } from './canvas';
import { items, treeItem } from './editor';

// The dashboard of widget-canvas.spec.ts: Dial.djson is shown by "left", passed 1 and drawn green, by
// "right" in the group "box", passed 2 and drawn blue, and by "inner" in Outer.djson. Its fill is red
// with its own value, and no item shows Spare.djson.
const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

const GREEN = '0,255,0';
const BLUE = '0,0,255';
const RED = '255,0,0';

expectNoConsoleErrors();
test.slow();

const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const path = (page: Page) => page.getByRole('navigation', { name: 'Opened widget' });
const heading = (page: Page, file: string) =>
  nav(page).getByRole('button', { name: file, exact: true });
const files = (page: Page) => nav(page).getByRole('heading', { level: 3 });
const received = (page: Page) => page.getByRole('group', { name: 'Values received' });
const line = (page: Page, name: string) => received(page).getByRole('group', { name, exact: true });
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => page.getByRole('textbox', { name: 'Formula text' });

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 30_000 });
}

async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z');
}

/** The colour drawn at a point of a dashboard `width` wide. */
const expectColour = (page: Page, width: number, x: number, y: number, colour: string) =>
  expect
    .poll(() =>
      page.evaluate<string>(`((canvas) => {
        if (!canvas) return '';
        const scale = canvas.width / ${String(width)};
        const { data } = canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1);
        return Array.from(data).slice(0, 3).join();
      })(document.querySelector('[aria-label="Screen preview"]'))`),
    )
    .toBe(colour);

/** Draws an item of the kind on a dashboard `width` wide. */
async function draw(
  page: Page,
  width: number,
  kind: string,
  box: [number, number, number, number],
) {
  const button = page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: kind, exact: true });
  await button.click();
  await expect(page.getByTestId('add-layer')).toBeVisible();
  await frame(page);
  const at = await canvas(page).boundingBox();
  if (at === null) throw new Error('Not laid out');
  const scale = at.width / width;
  const [left, top, right, bottom] = box;
  await page.mouse.move(at.x + left * scale, at.y + top * scale);
  await page.mouse.down();
  await page.mouse.move(at.x + right * scale, at.y + bottom * scale, { steps: 4 });
  await page.mouse.up();
  await expect(items(page).getByRole('treeitem', { selected: true })).toHaveCount(1);
}

async function action(page: Page, file: string, name: string) {
  await nav(page)
    .getByRole('button', { name: `Actions for ${file}` })
    .click();
  await page.getByRole('menuitem', { name }).click();
}

/** Sets the open formula to `text` by typing. */
async function type(page: Page, text: string) {
  await expect(formula(page)).toBeFocused();
  await keys(page, 'Control+a');
  await page.keyboard.insertText(text);
}

/** The texts of the last draw. */
async function recordTexts(page: Page) {
  await page.addInitScript(`
    window.drawn = [];
    const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      get() { return width.get.call(this); },
      set(value) {
        if (this.getAttribute('aria-label') === 'Screen preview') window.drawn = [];
        width.set.call(this, value);
      },
    });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.drawn.push(text);
      return fillText.call(this, text, ...rest);
    };
  `);
}
const expectTexts = (page: Page, texts: string[]) =>
  expect
    .poll(async () => (await page.evaluate<string[]>('window.drawn')).toSorted())
    .toEqual(texts);

test('a new widget with a bound text, placed twice with two values, and undone', async ({
  page,
}) => {
  await recordTexts(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'New dashboard' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Mine');
  await dialog.getByRole('textbox', { name: 'Width' }).fill('800');
  await dialog.getByRole('textbox', { name: 'Height' }).fill('480');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(files(page)).toHaveText(['Mine.djson (main)']);
  await expect(dialog).toHaveCount(0);

  await nav(page).getByRole('button', { name: 'New widget…' }).click();
  await expect(dialog).toContainText('New widget');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('MINE');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toContainText('is the dashboard itself');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Tag');
  await dialog.getByRole('textbox', { name: 'Width' }).fill('200');
  await dialog.getByRole('textbox', { name: 'Height' }).fill('100');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(path(page)).toHaveText(/^Mine›Tag\.djson/);
  await expect(page.getByRole('group', { name: 'Status' })).toContainText('200 × 100');

  // A variable the dashboard may give, and a text showing it.
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await page.getByRole('button', { name: 'Add variable' }).click();
  const settings = page.getByRole('region', { name: 'Variable settings' });
  await settings.getByRole('textbox', { name: 'Name' }).fill('Label');
  await settings.getByRole('textbox', { name: 'Name' }).press('Enter');
  await formula(page).click();
  await type(page, "'own'");
  await settings.getByRole('checkbox', { name: /dashboard|parent/i }).check();
  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await draw(page, 200, 'Text', [10, 10, 190, 90]);
  await page.evaluate('document.activeElement.blur()');
  await page
    .getByLabel('Inspected item')
    .getByRole('button', { name: /formula (of|to) text$/i })
    .click();
  await type(page, '[variable.Label]');
  await expectTexts(page, ['own']);

  await path(page).getByRole('button', { name: 'Mine', exact: true }).click();
  await expect(path(page)).toHaveCount(0);
  for (const [index, left] of [20, 300].entries()) {
    await draw(page, 800, 'Widget', [left, 20, left + 200, 120]);
    const file = page.getByLabel('Inspected item').getByRole('combobox', { name: 'Widget file' });
    await file.selectOption({ label: 'Tag.djson' });
    await expect(line(page, 'Label')).toContainText('the widget’s own value');
    await expect(line(page, 'Label').getByLabel('Result')).toHaveText('"own"');
    await received(page)
      .getByRole('button', { name: /received value Label/ })
      .click();
    await type(page, index === 0 ? "'one'" : "'two'");
    await expect(line(page, 'Label').getByLabel('Result')).toHaveText(
      index === 0 ? '"one"' : '"two"',
    );
  }
  await expectTexts(page, ['one', 'two']);

  // What was typed is one step.
  await undo(page);
  await expectTexts(page, ['one', 'own']);
  await keys(page, 'Control+Shift+z');
  await expectTexts(page, ['one', 'two']);
  const djson = await exported(page, 'Mine.djson');
  expect(djson).toContain('"Tag.djson"');
});

test('values received: set, shown as unused, taken away, and undone', async ({ page }) => {
  await open(page);
  await expectColour(page, 800, 70, 70, GREEN);
  await treeItem(page, 'WidgetItem', 'left').click();
  await expect(line(page, 'Value').getByLabel('Result')).toHaveText('1');
  await received(page)
    .getByRole('button', { name: 'Edit formula of received value Value' })
    .click();
  await expect(editor(page)).toContainText('Received value Value');
  // SimHub applies a format code to text settings only.
  await expect(formula(page)).toBeFocused();
  await expect(editor(page).getByRole('textbox', { name: 'Format code' })).toHaveCount(0);
  await type(page, '1 +');
  await expect(formula(page).locator('.cm-formula-error')).not.toHaveCount(0);
  await type(page, '1 + 1');
  await expectColour(page, 800, 70, 70, BLUE);
  await undo(page);
  await expectColour(page, 800, 70, 70, GREEN);

  await received(page).getByRole('button', { name: 'Stop passing Value' }).click();
  await expect(line(page, 'Value')).toContainText('the widget’s own value');
  await expect(line(page, 'Value').getByLabel('Result')).toHaveText('0');
  await expectColour(page, 800, 70, 70, RED);
  // Opening the formula of a value not set is no step.
  await received(page).getByRole('button', { name: 'Add formula to received value Value' }).click();
  await expect(formula(page)).toBeFocused();
  await undo(page);
  await expectColour(page, 800, 70, 70, GREEN);
  expect(itemIn(await exported(page, 'Widgets.djson'), 'left')).toEqual(
    itemIn(readFileSync(`${fixture}/Widgets.djson`, 'utf8'), 'left'),
  );

  // Another file reads neither.
  await page
    .getByLabel('Inspected item')
    .getByRole('combobox', { name: 'Widget file' })
    .selectOption({ label: 'Outer.djson' });
  await expect(received(page).getByText('Unused')).not.toHaveCount(0);
});

test('renames the opened widget, which stays open with its values', async ({ page }) => {
  await open(page);
  await expectColour(page, 800, 70, 70, GREEN);
  await heading(page, 'Dial.djson').click();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await expectColour(page, 200, 50, 50, GREEN);
  await heading(page, 'Dial.djson').focus();
  await keys(page, 'F2');
  const field = page.getByRole('textbox', { name: 'Name of Dial.djson' });
  await expect(field).toBeFocused();
  await field.fill('SPARE');
  await field.press('Enter');
  await expect(nav(page)).toContainText('already a widget called');
  await field.fill('Clock');
  await field.press('Enter');
  await expect(heading(page, 'Clock.djson')).toBeFocused();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await expectColour(page, 200, 50, 50, GREEN);
  await treeItem(page, 'TextItem', 'count').click();
  // The widget's own count goes on with the dashboard's.
  await expect(
    page
      .getByLabel('Inspected item')
      .getByRole('group', { name: 'Text', exact: true })
      .getByLabel('Result'),
  ).toHaveText('"behind 0"');
  const main = await exported(page, 'Widgets.djson');
  expect(main).not.toMatch(/dial\.djson/i);
  expect(itemIn(main, 'right')['FileName']).toBe('Clock.djson');

  await path(page).getByRole('button', { name: 'Widgets', exact: true }).click();
  await expectColour(page, 800, 350, 70, BLUE);
  await undo(page);
  await expect(heading(page, 'Dial.djson')).toBeVisible();
  await expectColour(page, 800, 350, 70, BLUE);
});

test('renames the opened widget in its settings', async ({ page }) => {
  await open(page);
  await heading(page, 'Spare.djson').click();
  const settings = page.getByRole('region', { name: 'Dashboard settings' });
  const name = settings.getByRole('textbox', { name: 'Name' });
  await expect(name).toHaveValue('Spare');
  await name.fill('Extra');
  await name.press('Enter');
  await expect(heading(page, 'Extra.djson')).toBeVisible();
  await expect(name).toHaveValue('Extra');
  await undo(page);
  await expect(heading(page, 'Spare.djson')).toBeVisible();
  await expect(name).toHaveValue('Spare');
});

test('duplicates a widget, opens the copy, and undoes it', async ({ page }) => {
  await open(page);
  await action(page, 'Dial.djson', 'Duplicate');
  await expect(path(page)).toHaveText(/^Widgets›Dial 2\.djson/);
  await expectColour(page, 200, 50, 50, RED);
  await undo(page);
  await expect(path(page)).toHaveCount(0);
  await expect(heading(page, 'Dial 2.djson')).toHaveCount(0);
  await expectColour(page, 800, 70, 70, GREEN);
});

test('asks before deleting a widget in use, and undo brings all of it back', async ({ page }) => {
  await open(page);
  await expectColour(page, 800, 70, 70, GREEN);
  await heading(page, 'Dial.djson').click();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await action(page, 'Dial.djson', 'Delete');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('3 items use this widget');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await keys(page, 'Escape');
  await expect(dialog).toHaveCount(0);
  await expect(path(page)).toHaveText(/^Widgets›left/);

  await action(page, 'Dial.djson', 'Delete');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(path(page)).toHaveCount(0);
  await expect(heading(page, 'Dial.djson')).toHaveCount(0);
  await treeItem(page, 'WidgetItem', 'left').click();
  await expect(page.getByLabel('Inspected item')).toContainText(
    'This dashboard has no widget file Dial.djson.',
  );
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const names = Object.keys(unzipSync(readFileSync(await (await download).path())));
  expect(names.filter((name) => name.includes('Dial'))).toEqual([]);

  await undo(page);
  await expect(heading(page, 'Dial.djson')).toBeVisible();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await expectColour(page, 200, 50, 50, GREEN);

  // One that no item shows goes at once.
  await action(page, 'Spare.djson', 'Delete');
  await expect(heading(page, 'Spare.djson')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
});

test('a copied widget item cannot be pasted into its own renamed widget', async ({ page }) => {
  await open(page);
  await expectColour(page, 800, 70, 70, GREEN);
  await treeItem(page, 'WidgetItem', 'left').click();
  await keys(page, 'Control+c');
  await heading(page, 'Dial.djson').click();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await heading(page, 'Dial.djson').dblclick();
  const field = page.getByRole('textbox', { name: 'Name of Dial.djson' });
  await field.fill('Clock');
  await field.press('Enter');
  await expect(heading(page, 'Clock.djson')).toBeVisible();
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+v');
  await expect(page.getByText(/A widget cannot contain itself/)).toBeVisible();
});

test('a widget screen’s settings follow a rename and close with a delete', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page);
  const settings = page.getByRole('region', { name: 'Screen settings' });
  const widgetSettings = page.getByRole('region', { name: 'Dashboard settings' });
  const screen = nav(page).getByRole('list', { name: 'Screens of Outer.djson' });
  await screen.getByRole('button', { name: 'Closed', exact: true }).click();
  await expect(settings.getByRole('heading', { name: 'Closed', exact: true })).toBeVisible();

  await heading(page, 'Outer.djson').focus();
  await keys(page, 'F2');
  const field = page.getByRole('textbox', { name: 'Name of Outer.djson' });
  await field.fill('Round');
  await field.press('Enter');
  await expect(heading(page, 'Round.djson')).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Closed', exact: true })).toBeVisible();
  // They still change that file.
  const colour = settings.getByLabel('Background', { exact: true });
  await colour.fill('#FF123456');
  await colour.press('Enter');
  expect(await exported(page, 'Round.djson')).toContain('#FF123456');

  // Nothing in the list is wider than it.
  const overflow = await page.evaluate<number>(`(() => {
    const list = document.querySelector('nav[aria-label="Screens"]');
    return list.scrollWidth - list.clientWidth;
  })()`);
  expect(overflow).toBe(0);

  await action(page, 'Round.djson', 'Delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(heading(page, 'Round.djson')).toHaveCount(0);
  await expect(settings).toHaveCount(0);
  await expect(widgetSettings).toContainText('Widgets.djson');

  // Opening a widget shows its own settings, whatever screen's were open.
  await nav(page).getByRole('button', { name: 'Pits', exact: true }).click();
  await expect(settings).toBeVisible();
  await heading(page, 'Spare.djson').click();
  await expect(settings).toHaveCount(0);
  await expect(widgetSettings).toContainText('Spare.djson');
});

test('manages widgets by keyboard in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page);
  const button = nav(page).getByRole('button', { name: 'Actions for Dial.djson' });
  await expect(button).toBeInViewport({ ratio: 1 });
  await button.focus();
  await keys(page, 'Enter');
  await expect(page.getByRole('menuitem', { name: 'Open' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Rename' }).focus();
  await keys(page, 'Enter');
  await expect(page.getByRole('textbox', { name: 'Name of Dial.djson' })).toBeFocused();
  await keys(page, 'Escape');
  await expect(heading(page, 'Dial.djson')).toBeFocused();
  await expect(nav(page).getByRole('button', { name: 'New widget…' })).toBeInViewport({ ratio: 1 });
});
