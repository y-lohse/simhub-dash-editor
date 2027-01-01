import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test, type Page } from '@playwright/test';
import { at, expectNoConsoleErrors, exported, frame, itemIn, open, selected } from './canvas';
import { screenRow, treeItem } from './editor';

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
async function expectInPlace(page: Page) {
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
      expect(off, `line ${String(index)} ${side} ${report}`).toBeLessThanOrEqual(TOLERANCE);
    }
  }
  // With the field clipped away nothing is left: the canvas does not draw the text too.
  await page.evaluate("document.activeElement.style.clipPath = 'inset(100%)'");
  expect(await ink(page, clip)).toEqual([]);
  await page.evaluate("document.querySelector('[data-text-editor]').style.clipPath = ''");
}

test('the typed text lies where the canvas draws it, wrapped and rotated', async ({ page }) => {
  await select(page, 'wrapped');
  await expectInPlace(page);
  await page.keyboard.press('Escape');
  await treeItem(page, 'GroupItem', 'tilted').getByTestId('toggle').click();
  await select(page, 'rotated');
  await expectInPlace(page);
});

test('typing on the canvas survives a screen change and undoes in one step', async ({ page }) => {
  await page.mouse.dblclick(...(await at(page, 170, 40)));
  await expect(field(page)).toBeFocused();
  await expectDrawn(page, 'HELLO', false);
  await page.keyboard.type('FIRST');
  await page.keyboard.press('Enter');
  await page.keyboard.type('SECOND');
  await screenRow(page, 'Other').click();
  await expect(field(page)).toHaveCount(0);
  await screenRow(page, 'Main').click();
  await expectDrawn(page, 'SECOND', true);
  expect(await textOf(page, 'plain')).toBe('FIRST\r\nSECOND');
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expectDrawn(page, 'HELLO', true);
  expect(await textOf(page, 'plain')).toBe('HELLO\r\nWORLD');
});

test('undo in the field undoes typing without undoing the previous item', async ({ page }) => {
  await page.mouse.dblclick(...(await at(page, 170, 40)));
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('KEPT');
  await page.keyboard.press('Escape');
  await expectDrawn(page, 'KEPT', true);
  await select(page, 'centre');
  await enter(page);
  await expect(field(page)).toBeFocused();
  const before = await field(page).inputValue();
  await page.keyboard.type('X');
  await expect(field(page)).toHaveValue('X');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field(page)).toHaveValue(before);
  await expect(field(page)).toBeFocused();
  await expectDrawn(page, 'KEPT', true);
});
