import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openTestValues, treeItem } from './editor';

// An 800 × 480 screen with three texts, the fonts Turret Road (two files) and D-DIN Condensed:
// "title" with two lines ended by \r\n and undeclared keys; "gauge", whose switch for equal-width
// characters has a formula (speed over 50) and is not written; and "odd", with values no list knows.
// D-DIN Condensed is offered as "D-DIN DINCondensed", the name SimHub writes for that file.
const fixture = fileURLToPath(new URL('./fixtures/TextSettings', import.meta.url));
const original = readFileSync(`${fixture}/TextSettings.djson`, 'utf8');

// A string, not a function: e2e/ compiles without the DOM types. Records the last draw of the
// screen canvas.
const instrument = `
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
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
    window.drawn.push({ text, x: Math.round(x), y: Math.round(y), font: this.font, colour: this.fillStyle });
    return fillText.call(this, text, x, y);
  };
`;

interface Drawn {
  text: string;
  x: number;
  y: number;
  font: string;
  colour: string;
}

const drawn = (page: Page) => page.evaluate<Drawn[]>('window.drawn');
const drawnAs = async (page: Page, text: string) =>
  (await drawn(page)).find((run) => run.text === text);

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const list = (page: Page, name: string) => panel(page).getByRole('combobox', { name, exact: true });
const typography = (page: Page) => panel(page).getByRole('region', { name: 'Typography' });
const italic = (page: Page) => typography(page).getByRole('button', { name: 'Italic' });
const align = (page: Page, name: string) =>
  typography(page).locator('label').filter({ hasText: name });
const card = (page: Page, name: string) => panel(page).getByRole('group', { name, exact: true });
const select = (page: Page, name: string) => treeItem(page, 'TextItem', name).click();
const monospaced = (page: Page) =>
  panel(page).getByRole('switch', { name: 'Equal-width characters' });
/** Leaves the field, which keeps the undo keys to itself. */
const blur = (page: Page) => page.evaluate('document.activeElement.blur()');
const undo = async (page: Page) => {
  await blur(page);
  await page.keyboard.press('Control+z');
};
const canvasMode = (page: Page) => page.getByRole('radiogroup', { name: 'Canvas mode' });

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const isExported = (value: unknown): value is { Screens: { Items: Json[] }[] } =>
  isObject(value) && 'Screens' in value;

/** The item named `name` of a dashboard's text, as JSON text so that key order counts. */
function item(text: string, name: string): string {
  const value: unknown = JSON.parse(text);
  if (!isExported(value)) throw new Error('Not a dashboard');
  return JSON.stringify(value.Screens[0]?.Items.find((entry) => entry['Name'] === name));
}

function changed(name: string, change: (props: Json) => void): string {
  const props: unknown = JSON.parse(item(original, name));
  if (!isObject(props)) throw new Error('Not an item');
  change(props);
  return JSON.stringify(props);
}

async function exported(page: Page, name: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const entry = Object.keys(files).find((key) => key.endsWith('.djson'));
  const bytes = entry === undefined ? undefined : files[entry];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return item(strFromU8(bytes), name);
}

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.font).toContain('Turret Road');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('text, font, size and alignment change the canvas, undo and export', async ({ page }) => {
  await select(page, 'title');
  const text = field(page, 'Text');
  await expect(text).toHaveValue('Hello\nthere');

  // Enter makes a new line; keys of the canvas are typed.
  await text.selectText();
  await text.press('ArrowRight');
  await text.press('Enter');
  await text.pressSequentially('sS');
  await expect(canvasMode(page).getByRole('radio', { name: 'Live' })).toBeChecked();
  expect(await drawnAs(page, 'sS')).toBeUndefined();
  await blur(page);
  await expect.poll(() => drawnAs(page, 'sS')).toBeDefined();

  const font = field(page, 'Font').or(list(page, 'Font'));
  await font.click();
  const options = page.getByRole('listbox').getByRole('option');
  await expect(options).toHaveText([
    'D-DIN DINCondensed (D-DIN Condensed)',
    'Turret Road',
    'Add font…',
  ]);
  await expect(options.getByText('D-DIN DINCondensed')).toHaveCSS(
    'font-family',
    /"D-DIN DINCondensed"/,
  );
  await options.getByText('D-DIN DINCondensed').click();
  await expect(font).toHaveValue('D-DIN DINCondensed');
  await expect
    .poll(async () => (await drawnAs(page, 'Hello'))?.font)
    .toContain('D-DIN DINCondensed');

  await field(page, 'Size').fill('60');
  await field(page, 'Size').press('Enter');
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.font).toContain('60px');

  const left = (await drawnAs(page, 'Hello'))?.x ?? 0;
  await align(page, 'Right').click();
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.x).toBeGreaterThan(left);

  expect(await exported(page, 'title')).toBe(
    changed('title', (props) => {
      props['Text'] = 'Hello\r\nthere\r\nsS';
      props['Font'] = 'D-DIN DINCondensed';
      props['FontSize'] = 60;
      props['HorizontalAlignment'] = 2;
    }),
  );

  await undo(page);
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.x).toBe(left);
  await undo(page);
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.font).toContain('40px');
  await undo(page);
  await expect(font).toHaveValue('Turret Road');
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.font).toContain('Turret Road');
  await undo(page);
  await expect(text).toHaveValue('Hello\nthere');
  expect(await exported(page, 'title')).toBe(item(original, 'title'));
});

test('a visit of the text field is one step; Esc and no change write nothing', async ({ page }) => {
  await select(page, 'title');
  const text = field(page, 'Text');

  await text.fill('other');
  await text.press('Escape');
  await expect(text).toHaveValue('Hello\nthere');
  await expect(treeItem(page, 'TextItem', 'title')).toHaveAttribute('aria-selected', 'true');
  // Typed and taken back: the line breaks stay as the file has them.
  await text.selectText();
  await text.press('ArrowRight');
  await text.pressSequentially('x');
  await text.press('Backspace');
  await blur(page);
  expect(await exported(page, 'title')).toBe(item(original, 'title'));

  await text.fill('one\ntwo');
  await field(page, 'Size').click();
  await undo(page);
  await expect(text).toHaveValue('Hello\nthere');
});

test('another font name can be typed and is warned about next to the field', async ({ page }) => {
  await select(page, 'title');
  const font = field(page, 'Font').or(list(page, 'Font'));
  const warning = typography(page).getByText(/This text has Font "Comic"/);
  await expect(typography(page).getByText(/This text has/)).toHaveCount(0);

  await font.fill('Comic');
  // Every font stays in the list while typing, and so does "Add font…".
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(3);
  await font.press('Enter');
  await expect(warning).toContainText('not one of the dashboard');
  await expect(warning).toContainText('drawn with sans-serif');
  await font.fill('Verdana');
  await font.press('Escape');
  await expect(font).toHaveValue('Turret Road');
  await expect(warning).toHaveCount(0);
  await expect(treeItem(page, 'TextItem', 'title')).toHaveAttribute('aria-selected', 'true');
  await blur(page);
  expect(await exported(page, 'title')).toBe(item(original, 'title'));

  // An option taken with the keyboard.
  await font.click();
  await font.press('ArrowDown');
  await font.press('Enter');
  await expect(font).toHaveValue('D-DIN DINCondensed');
  await blur(page);
  expect(await exported(page, 'title')).toBe(
    changed('title', (props) => {
      props['Font'] = 'D-DIN DINCondensed';
    }),
  );
});

test('weights are marked, unknown values shown, padding edited one by one', async ({ page }) => {
  await select(page, 'title');
  const weights = list(page, 'Weight').locator('option');
  await expect(weights.filter({ hasText: '✓' })).toHaveText(['Normal ✓', 'Medium ✓']);
  await list(page, 'Weight').selectOption({ label: 'Medium ✓' });
  await italic(page).click();
  await align(page, 'Bottom').click();
  await list(page, 'Wrapping').selectOption('Wrap');
  await field(page, 'Text colour').fill('#ffff0000');
  await field(page, 'Text colour').press('Enter');
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.colour).toBe('#ff0000');
  expect((await drawnAs(page, 'Hello'))?.font).toMatch(/italic 500/);

  const x = (await drawnAs(page, 'Hello'))?.x ?? 0;
  await field(page, 'Padding').fill('5');
  await field(page, 'Padding').press('Enter');
  await panel(page).getByRole('button', { name: 'Edit padding one by one' }).click();
  await field(page, 'Padding left').fill('30');
  await field(page, 'Padding left').press('Enter');
  await expect.poll(async () => (await drawnAs(page, 'Hello'))?.x).toBe(x + 30);

  expect(await exported(page, 'title')).toBe(
    changed('title', (props) => {
      props['TextPadding'] = {
        Odd: 1,
        PaddingTop: 5,
        PaddingRight: 5,
        PaddingBottom: 5,
        PaddingLeft: 30,
      };
      props['FontWeight'] = 'Medium';
      props['FontStyle'] = 'Italic';
      props['VerticalAlignment'] = 2;
      props['TextWrapping'] = 2;
      props['TextColor'] = '#FFFF0000';
    }),
  );

  await select(page, 'odd');
  await expect(list(page, 'Weight').locator('option:checked')).toHaveText('DemiBold');
  await expect(typography(page).getByText('3', { exact: true })).toBeVisible();
  await expect(panel(page)).not.toContainText('cannot be used');
  await expect(weights.filter({ hasText: '✓' })).toHaveCount(0);
  await expect(typography(page)).toContainText('This text has Font "Arial"');
  expect(await exported(page, 'odd')).toBe(item(original, 'odd'));
});

test('the equal-width details follow their switch, computed live and written static', async ({
  page,
}) => {
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await speed.fill('10');
  await speed.press('Enter');
  await page.getByRole('tab', { name: 'Properties' }).click();
  await select(page, 'gauge');
  await expect(card(page, 'Equal-width characters')).toBeVisible();
  await expect(field(page, 'Character width')).toHaveCount(0);
  await expect(panel(page).getByRole('region', { name: 'Other formulas' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Test values' }).click();
  await speed.fill('60');
  await speed.press('Enter');
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expect(field(page, 'Character width')).toHaveValue('30');
  await expect(field(page, 'Special width')).toHaveValue('20');
  await expect(field(page, 'Special characters')).toHaveValue('.,:;');
  await expect.poll(() => drawnAs(page, ':')).toBeDefined();

  // The file has no such key, so the written switch is off.
  await canvasMode(page).getByText('Static', { exact: true }).click();
  await expect(monospaced(page)).not.toBeChecked();
  await expect(field(page, 'Character width')).toHaveCount(0);
  await monospaced(page).click({ force: true });
  await expect(field(page, 'Character width')).toHaveValue('30');
  await field(page, 'Character width').fill('45.5');
  await field(page, 'Character width').press('Enter');
  await field(page, 'Special width').fill('12');
  await field(page, 'Special width').press('Enter');
  await field(page, 'Special characters').fill(':');
  await field(page, 'Special characters').press('Enter');
  await monospaced(page).click({ force: true });
  await expect(field(page, 'Character width')).toHaveCount(0);
  expect(await exported(page, 'gauge')).toBe(
    changed('gauge', (props) => {
      props['UseMonospacedText'] = false;
      props['CharWidth'] = 45.5;
      props['SpecialCharsWidth'] = 12;
      props['SpecialChars'] = ':';
    }),
  );
});

/** How many pixels of the screen are clearly red, which nothing in the fixture is. */
const red = (page: Page) =>
  page.evaluate<number>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] > 140 && data[i + 1] < 40 && data[i + 2] < 80) count++;
    return count;
  })()`);

const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};

test('the shadow settings change the canvas, undo and export', async ({ page }) => {
  await select(page, 'title');
  await expect(field(page, 'Shadow distance')).toHaveValue('0');
  await expect(field(page, 'Shadow blur')).toHaveValue('0');
  await expect(field(page, 'Shadow colour')).toHaveValue('#FF808080');
  await expect(field(page, 'Shadow direction (°)')).toHaveValue('315');
  expect(await red(page)).toBe(0);

  await enter(page, 'Shadow colour', '#ffff0000');
  await enter(page, 'Shadow distance', '12');
  await expect.poll(() => red(page)).toBeGreaterThan(50);
  const sharp = await red(page);
  await enter(page, 'Shadow blur', '8');
  await expect.poll(() => red(page)).toBeLessThan(sharp / 2);
  await enter(page, 'Shadow direction (°)', '90');
  await expect(field(page, 'Shadow direction (°)')).toHaveValue('90');

  expect(await exported(page, 'title')).toBe(
    changed('title', (props) => {
      props['ShadowColor'] = '#FFFF0000';
      props['ShadowDepth'] = 12;
      props['ShadowBlur'] = 8;
      props['ShadowDirection'] = 90;
    }),
  );

  await undo(page);
  await expect(field(page, 'Shadow direction (°)')).toHaveValue('315');
  await undo(page);
  await expect.poll(() => red(page)).toBe(sharp);
  await undo(page);
  await expect.poll(() => red(page)).toBe(0);
  await undo(page);
  await expect(field(page, 'Shadow colour')).toHaveValue('#FF808080');
  expect(await exported(page, 'title')).toBe(item(original, 'title'));
});

test('the shadow of several texts is edited together', async ({ page }) => {
  await select(page, 'title');
  await treeItem(page, 'TextItem', 'odd').click({ modifiers: ['ControlOrMeta'] });
  await enter(page, 'Shadow colour', '#ffff0000');
  await enter(page, 'Shadow distance', '12');
  await expect.poll(() => red(page)).toBeGreaterThan(50);
  for (const name of ['title', 'odd']) {
    expect(await exported(page, name)).toBe(
      changed(name, (props) => {
        props['ShadowColor'] = '#FFFF0000';
        props['ShadowDepth'] = 12;
      }),
    );
  }
  await undo(page);
  await undo(page);
  await expect.poll(() => red(page)).toBe(0);
  expect(await exported(page, 'odd')).toBe(item(original, 'odd'));
});

test('weight, italic and vertical alignment each redraw and undo in one step', async ({ page }) => {
  await select(page, 'title');
  const hello = () => drawnAs(page, 'Hello');
  const before = await hello();
  await list(page, 'Weight').selectOption({ label: 'Medium ✓' });
  await expect.poll(async () => (await hello())?.font).toContain('500');
  const medium = await hello();
  await italic(page).click();
  await expect.poll(async () => (await hello())?.font).toContain('italic 500');
  const slanted = await hello();
  const top = typography(page).getByRole('radio', { name: 'Top' });
  await top.press('ArrowDown');
  await expect(typography(page).getByRole('radio', { name: 'Middle' })).toBeChecked();
  await expect.poll(async () => (await hello())?.y).toBeGreaterThan(slanted?.y ?? 0);
  expect(await exported(page, 'title')).toBe(
    changed('title', (props) => {
      props['FontWeight'] = 'Medium';
      props['FontStyle'] = 'Italic';
      props['VerticalAlignment'] = 1;
    }),
  );
  for (const previous of [slanted, medium, before]) {
    await undo(page);
    await expect.poll(hello).toEqual(previous);
  }
  expect(await exported(page, 'title')).toBe(item(original, 'title'));
});

test('mixed alignments select nothing and a click aligns both texts', async ({ page }) => {
  await select(page, 'title');
  await treeItem(page, 'TextItem', 'gauge').click({ modifiers: ['ControlOrMeta'] });
  const block = typography(page);
  await expect(block.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(block.getByRole('radiogroup', { name: 'Horizontal align' })).toHaveAttribute(
    'title',
    'Mixed',
  );
  await expect(block.getByRole('radiogroup', { name: 'Vertical align' })).toHaveAttribute(
    'title',
    'Mixed',
  );
  await expect(italic(page)).toHaveAttribute('title', 'Mixed');
  await align(page, 'Centre').click();
  await align(page, 'Middle').click();
  for (const name of ['title', 'gauge']) {
    expect(await exported(page, name)).toBe(
      changed(name, (props) => {
        props['HorizontalAlignment'] = 1;
        props['VerticalAlignment'] = 1;
      }),
    );
  }
  await block.getByRole('radio', { name: 'Centre' }).press('ArrowRight');
  await expect(block.getByRole('radio', { name: 'Right' })).toBeChecked();
});

test('Oblique survives selection, toggles off and can be chosen again', async ({ page }) => {
  await select(page, 'gauge');
  await expect(italic(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(italic(page)).toHaveAttribute('title', 'Oblique');
  const block = typography(page);
  await expect(block.getByRole('button', { name: /Add formula/ })).toHaveCount(2);
  await expect(block.getByRole('button', { name: 'Reset style' })).toBeVisible();
  const font = async () => (await drawnAs(page, '12:34'))?.font;
  const slanted = await font();
  expect(slanted).toMatch(/italic|oblique/);
  expect(await exported(page, 'gauge')).toBe(item(original, 'gauge'));
  await italic(page).click();
  await expect(italic(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(font).not.toBe(slanted);
  const upright = await font();
  await expect(block.getByRole('button', { name: 'Reset style' })).toHaveCount(0);
  const normal = changed('gauge', (props) => {
    props['FontStyle'] = 'Normal';
  });
  expect(await exported(page, 'gauge')).toBe(normal);
  await typography(page).getByRole('button', { name: 'Style', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Oblique' }).click();
  await expect(italic(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(font).toBe(slanted);
  expect(await exported(page, 'gauge')).toBe(item(original, 'gauge'));
  await undo(page);
  await expect.poll(font).toBe(upright);
  expect(await exported(page, 'gauge')).toBe(normal);
});
