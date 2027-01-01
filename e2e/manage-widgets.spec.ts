import { expect, test, type Page } from '@playwright/test';
import { canvas, exported, expectNoConsoleErrors, frame, keys } from './canvas';
import { expectCanvasFile, fileAction, fileName, fileRow, items, screenNav } from './editor';
import { withoutUserFiles } from './user-files';

expectNoConsoleErrors();
const received = (page: Page) => page.getByRole('group', { name: 'Values received' });
const line = (page: Page, name: string) => received(page).getByRole('group', { name, exact: true });
const formula = (page: Page) => page.getByRole('textbox', { name: 'Formula text' });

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

/** Sets the open formula to `text` by typing. */
async function type(page: Page, text: string) {
  await expect(formula(page)).toBeFocused();
  await keys(page, 'ControlOrMeta+a');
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
      if (this.canvas.getAttribute('aria-label') === 'Screen preview') window.drawn.push(text);
      return fillText.call(this, text, ...rest);
    };
  `);
}
const expectTexts = (page: Page, texts: string[]) =>
  expect
    .poll(async () => (await page.evaluate<string[]>('window.drawn')).toSorted())
    .toEqual(texts);

test('create a widget, place it with two values, rename it and undo deleting it', async ({
  page,
}) => {
  await recordTexts(page);
  await withoutUserFiles(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'New dashboard' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Mine');
  await dialog.getByRole('textbox', { name: 'Width' }).fill('800');
  await dialog.getByRole('textbox', { name: 'Height' }).fill('480');
  await dialog.getByRole('button', { name: 'Create' }).click();

  await expect(dialog).toHaveCount(0);
  await screenNav(page).getByRole('button', { name: 'Add a widget' }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Tag');
  await dialog.getByRole('textbox', { name: 'Width' }).fill('200');
  await dialog.getByRole('textbox', { name: 'Height' }).fill('100');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);
  await expectCanvasFile(page, 'Tag');

  // A variable the dashboard may give, and a text showing it.
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await page.getByRole('button', { name: /^Add a variable to / }).click();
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

  await fileName(page, 'Mine').click();
  await expectCanvasFile(page, 'Mine');
  for (const [left, value] of [
    [20, 'one'],
    [300, 'two'],
  ] as const) {
    await draw(page, 800, 'Widget', [left, 20, left + 200, 120]);
    const file = page.getByLabel('Inspected item').getByRole('combobox', { name: 'Widget file' });
    await file.selectOption({ label: 'Tag.djson' });
    await received(page)
      .getByRole('button', { name: /received value Label/ })
      .click();
    await type(page, "'" + value + "'");
    await expect(line(page, 'Label').getByLabel('Result')).toHaveText('"' + value + '"');
  }
  await expectTexts(page, ['one', 'two']);

  await fileAction(page, 'Tag', 'Rename');
  const name = page.getByRole('textbox', { name: 'Name of Tag' });
  await name.fill('Badge');
  await name.press('Enter');
  await expect(fileRow(page, 'Badge')).toBeVisible();
  const before = await exported(page, 'Mine.djson');
  const badge = await exported(page, 'Badge.djson');
  expect(before.match(/"Badge[.]djson"/g)).toHaveLength(2);
  await expectTexts(page, ['one', 'two']);

  await fileAction(page, 'Badge', 'Delete');
  await expect(dialog).toContainText('2 items use this widget');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await keys(page, 'Escape');
  await expect(dialog).toHaveCount(0);
  await expectTexts(page, ['one', 'two']);

  await fileAction(page, 'Badge', 'Delete');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(fileRow(page, 'Badge')).toHaveCount(0);
  await expectTexts(page, ['WidgetItem', 'WidgetItem']);
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z');
  await expect(fileRow(page, 'Badge')).toBeVisible();
  await expectTexts(page, ['one', 'two']);
  expect(await exported(page, 'Mine.djson')).toBe(before);
  expect(await exported(page, 'Badge.djson')).toBe(badge);
});
