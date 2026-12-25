import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  canvas,
  click,
  expectNoConsoleErrors,
  exported,
  frame,
  itemIn,
  open,
  selected,
} from './canvas';
import { items, treeItem } from './editor';

// An 800 × 480 screen of green Turret Road texts: "plain", "centre" and "end" in each alignment,
// some padded; "wrapped"; "rotated" turned in the turned group "tilted"; "mono" with equal-width
// characters; "formula" whose Text a formula sets; "locked", and "inside" the locked group "safe";
// "mixed" with two kinds of line breaks. A second screen, "Other", is empty.
const fixture = fileURLToPath(new URL('./fixtures/TextEditing', import.meta.url));

// A string, not a function: e2e/ compiles without the DOM types. Records the texts of the last
// draw of the screen canvas.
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
    if (this.canvas.getAttribute('aria-label') === 'Screen preview') window.drawn.push(text);
    return fillText.call(this, text, x, y);
  };
`;

expectNoConsoleErrors();
// Zooming, exporting and reading screenshots take a while.
test.slow();
test.use({ viewport: { width: 1600, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(instrument);
  await open(page, fixture);
  await expectDrawn(page, 'HELLO', true);
});

const field = (page: Page) => page.getByRole('textbox', { name: 'Text on the canvas' });
const expectDrawn = (page: Page, text: string, drawn: boolean) =>
  expect
    .poll(() => page.evaluate<boolean>(`window.drawn.includes(${JSON.stringify(text)})`))
    .toBe(drawn);
const undo = (page: Page) => page.keyboard.press('Control+z');
const redo = (page: Page) => page.keyboard.press('Control+Shift+z');

async function doubleClick(page: Page, x: number, y: number) {
  await page.mouse.dblclick(...(await at(page, x, y)));
}

async function select(page: Page, name: string) {
  await treeItem(page, 'TextItem', name).click();
  await expect(selected(page)).toHaveCount(1);
}

/** Enter only acts while nothing is focused. */
async function enter(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Enter');
}

const textOf = async (page: Page, name: string) =>
  itemIn(await exported(page, 'TextEditing.djson'), name)['Text'];

interface Ink {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where the green of the texts is on the page within `clip`: the box of each run of rows with ink,
 * which for upright text is one of each line.
 */
async function ink(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  await frame(page);
  await frame(page);
  const image = await loadImage(await page.screenshot({ clip }));
  const context = createCanvas(image.width, image.height).getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  const rows: Ink[] = [];
  let open: Ink | null = null;
  for (let y = 0; y < image.height; y++) {
    const columns: number[] = [];
    for (let x = 0; x < image.width; x++) {
      const [r = 0, g = 0, b = 0] = data.subarray((y * image.width + x) * 4);
      if (g > 60 && r < g * 0.6 && b < g * 0.6) columns.push(x);
    }
    if (columns.length === 0) {
      open = null;
      continue;
    }
    if (open === null) {
      open = { left: Infinity, top: y, right: 0, bottom: y };
      rows.push(open);
    }
    open.left = Math.min(open.left, ...columns);
    open.right = Math.max(open.right, ...columns);
    open.bottom = y;
  }
  return rows;
}

/** The box around the selected item's outline, a little larger. */
async function around(page: Page) {
  await frame(page);
  const layer = await page.getByTestId('selection-layer').boundingBox();
  const points = await selected(page).getAttribute('points');
  if (layer === null || points === null) throw new Error('No outline');
  const corners = points.split(' ').map((point) => point.split(',').map(Number));
  const xs = corners.map(([x = NaN]) => layer.x + x);
  const ys = corners.map(([, y = NaN]) => layer.y + y);
  const x = Math.min(...xs) - 4;
  const y = Math.min(...ys) - 4;
  return { x, y, width: Math.max(...xs) - x + 4, height: Math.max(...ys) - y + 4 };
}

/** How far apart, in CSS pixels, the ink of the canvas and of the field may be. */
const TOLERANCE = 2;

/** The field's text must lie where the canvas drew the selected item's. */
async function expectInPlace(page: Page, tolerance = TOLERANCE) {
  await page.mouse.move(0, 0);
  const clip = await around(page);
  const drawn = await ink(page, clip);
  expect(drawn.length, JSON.stringify(clip)).toBeGreaterThan(0);
  await enter(page);
  await expect(field(page)).toBeFocused();
  // No highlighted selection, whose colours are not the text's.
  await page.keyboard.press('ArrowLeft');
  const typed = await ink(page, clip);
  const report = JSON.stringify({ drawn, typed });
  expect(typed.length, report).toBe(drawn.length);
  for (const [index, line] of typed.entries()) {
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      const off = Math.abs(line[side] - (drawn[index]?.[side] ?? NaN));
      expect(off, `line ${String(index)} ${side} ${report}`).toBeLessThanOrEqual(tolerance);
    }
  }
  // With the field clipped away nothing is left: the canvas does not draw the text too.
  await page.evaluate("document.activeElement.style.clipPath = 'inset(100%)'");
  expect(await ink(page, clip)).toEqual([]);
  await page.evaluate("document.querySelector('[data-text-editor]').style.clipPath = ''");
}

/** Zooms to exactly `percent` from 100 %, keeping the dashboard point under the pointer. */
async function zoom(page: Page, percent: 50 | 100 | 200, x: number, y: number) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Shift+Digit1');
  await frame(page);
  await page.keyboard.press('Control+0');
  await frame(page);
  let left = Math.log(percent / 100);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.move(box.x + (x / 800) * box.width, box.y + (y / 480) * box.height);
  await page.keyboard.down('Control');
  while (Math.abs(left) > 0.001) {
    const step = Math.max(-0.25, Math.min(0.25, left));
    await page.mouse.wheel(0, -step * 100);
    left -= step;
  }
  await page.keyboard.up('Control');
  await expect(page.getByRole('group', { name: 'Status' })).toContainText(`−${String(percent)}%+`);
}

const PLACED = [
  ['plain', 170, 80],
  ['centre', 440, 75],
  ['end', 670, 75],
  ['wrapped', 115, 230],
  ['rotated', 430, 240],
] as const;

for (const percent of [50, 100, 200] as const) {
  test(`the typed text lies where the canvas draws it, at ${String(percent)} %`, async ({
    page,
  }) => {
    for (const [name, x, y] of PLACED) {
      if (name === 'rotated') {
        await treeItem(page, 'GroupItem', 'tilted').getByTestId('toggle').click();
      }
      await select(page, name);
      await zoom(page, percent, x, y);
      await expectInPlace(page);
      await page.keyboard.press('Escape');
      await expect(field(page)).toHaveCount(0);
    }
  });
}

test('a text with equal-width characters starts and ends near where it is drawn', async ({
  page,
}) => {
  // A field cannot give each character its cell: the first and last are where they are drawn.
  await select(page, 'mono');
  await expectInPlace(page, 3);
});

test('a plain, a rotated and a zoomed text are edited, each in one undo step', async ({ page }) => {
  await doubleClick(page, 170, 40);
  await expect(field(page)).toBeFocused();
  await expectDrawn(page, 'HELLO', false);
  await page.keyboard.type('FIRST');
  await page.keyboard.press('Enter');
  await page.keyboard.type('SECOND');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  await expectDrawn(page, 'SECOND', true);
  // Esc kept the selection.
  await expect(selected(page)).toHaveCount(1);
  expect(await textOf(page, 'plain')).toBe('FIRST\r\nSECOND');
  await page.evaluate('document.activeElement.blur()');
  await undo(page);
  await expectDrawn(page, 'HELLO', true);
  expect(await textOf(page, 'plain')).toBe('HELLO\r\nWORLD');
  await page.evaluate('document.activeElement.blur()');
  await undo(page);
  await expectDrawn(page, 'HELLO', true);
  await redo(page);
  await expectDrawn(page, 'SECOND', true);
  await undo(page);

  // Into the group first, then into the text.
  await click(page, 430, 240);
  await expect(selected(page)).toHaveAttribute('data-path', '4');
  await doubleClick(page, 430, 240);
  await expect(selected(page)).toHaveAttribute('data-path', '4.0');
  await expect(field(page)).toHaveCount(0);
  await doubleClick(page, 430, 240);
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('ROUND');
  // A click elsewhere finishes, and selects what it is on.
  await click(page, 170, 40);
  await expect(field(page)).toHaveCount(0);
  await expect(selected(page)).toHaveAttribute('data-path', '0');
  await expectDrawn(page, 'ROUND', true);
  expect(await textOf(page, 'rotated')).toBe('ROUND');
  await page.evaluate('document.activeElement.blur()');
  await undo(page);
  await expectDrawn(page, 'TURNED', true);

  await select(page, 'centre');
  await zoom(page, 200, 440, 75);
  await enter(page);
  await page.keyboard.type('BIG');
  // The list takes the focus.
  await treeItem(page, 'TextItem', 'end').click();
  await expect(field(page)).toHaveCount(0);
  await expectDrawn(page, 'BIG', true);
  await page.evaluate('document.activeElement.blur()');
  await undo(page);
  await expectDrawn(page, 'CDEFGH', true);
});

test('line breaks stay as they were, and an unchanged text leaves no step', async ({ page }) => {
  const before = await exported(page, 'TextEditing.djson');
  await select(page, 'mixed');
  await enter(page);
  // The Enter that started added no line.
  await expect(field(page)).toHaveValue('A\nB\nC');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('!');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  expect(await exported(page, 'TextEditing.djson')).toBe(before);
  await enter(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  expect(await textOf(page, 'mixed')).toBe('A\r\nB\nC!');
  // One step: the unchanged edit before left none.
  await page.evaluate('document.activeElement.blur()');
  await undo(page);
  expect(await exported(page, 'TextEditing.djson')).toBe(before);
});

test('keys stay in the field, and undo there undoes typing', async ({ page }) => {
  await select(page, 'centre');
  await enter(page);
  await page.keyboard.type('sab');
  const status = page.getByRole('group', { name: 'Status' });
  const zoomed = await status.textContent();
  for (const key of ['ArrowLeft', 'Delete', '[', ']', 'Control+c', 'Control+d', 'Control+=']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Space');
  await expect(field(page)).toHaveValue('sa[] ');
  await page.keyboard.press('Home');
  // The caret stays where the typing is.
  await page.keyboard.type('xy');
  await expect(field(page)).toHaveValue('xysa[] ');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  // The browser's own menu, to paste, not the items'.
  await field(page).click({ button: 'right' });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  await expect(items(page).getByRole('treeitem')).toHaveCount(10);
  expect(await status.textContent()).toBe(zoomed);
  await undo(page);
  await expect(field(page)).not.toHaveValue('sa[] ');
  await expect(field(page)).toBeFocused();
  // The Enter or Esc that ends a composition is the input method's.
  await page.evaluate(
    "document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))",
  );
  await expect(field(page)).toBeFocused();
});

test('zooming and panning keep the field on the text', async ({ page }) => {
  await select(page, 'plain');
  await enter(page);
  const before = await field(page).boundingBox();
  const [x, y] = await at(page, 60, 40);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -30);
  await expect.poll(async () => (await field(page).boundingBox())?.y).not.toBe(before?.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -25);
  await page.keyboard.up('Control');
  await expect
    .poll(async () => (await field(page).boundingBox())?.width)
    .toBeGreaterThan((before?.width ?? NaN) * 1.2);
  await expect(field(page)).toBeFocused();
});

test('a text a formula sets is typed in static mode, and opens its formula in live mode', async ({
  page,
}) => {
  const formula = itemIn(await exported(page, 'TextEditing.djson'), 'formula')['Bindings'];
  await expectDrawn(page, 'COMPUTED', true);
  // Too low for the panel to show the Text settings without scrolling.
  await page.setViewportSize({ width: 1600, height: 650 });
  await click(page, 80, 360);
  await doubleClick(page, 80, 360);
  await expect(page.getByRole('region', { name: 'Formula editor' })).toContainText(
    'formula · Text',
  );
  await expect(field(page)).toHaveCount(0);
  // It is loaded when first opened, and takes the focus once it is there.
  await expect(page.locator('.cm-content')).toBeFocused();
  await enter(page);
  await expect(field(page)).toHaveCount(0);

  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('s');
  await expectDrawn(page, 'WRITTEN', true);
  await doubleClick(page, 80, 360);
  await expect(field(page)).toHaveValue('WRITTEN');
  await page.keyboard.type('TYPED');
  await page.keyboard.press('Escape');
  await expectDrawn(page, 'TYPED', true);
  const item = itemIn(await exported(page, 'TextEditing.djson'), 'formula');
  expect(item['Text']).toBe('TYPED');
  expect(item['Bindings']).toEqual(formula);
});

test('a locked text, its own lock or its group’s, is not edited', async ({ page }) => {
  await doubleClick(page, 320, 360);
  await select(page, 'locked');
  await enter(page);
  await expect(field(page)).toHaveCount(0);
  await doubleClick(page, 320, 360);
  await expect(field(page)).toHaveCount(0);
  await treeItem(page, 'GroupItem', 'safe').getByTestId('toggle').click();
  await select(page, 'inside');
  await enter(page);
  await expect(field(page)).toHaveCount(0);
  await expectDrawn(page, 'INSIDE', true);
});

test('Enter is left to the list and menus, and another screen or dashboard ends the typing', async ({
  page,
}) => {
  await treeItem(page, 'TextItem', 'plain').click();
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveCount(0);
  await click(page, 170, 40);
  await page.mouse.click(...(await at(page, 170, 40)), { button: 'right' });
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await select(page, 'plain');
  await enter(page);
  await page.keyboard.type('KEPT');
  await page.getByRole('navigation', { name: 'Screens' }).getByText('Other').click();
  await expect(field(page)).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'Main' })
    .click();
  await expectDrawn(page, 'KEPT', true);

  await select(page, 'plain');
  await enter(page);
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  // The dialog about the changes takes the focus.
  await expect(field(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Open without exporting' }).click();
  await expectDrawn(page, 'HELLO', true);
});
