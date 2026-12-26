import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  canvas,
  click,
  drag,
  expectNoConsoleErrors,
  exported,
  frame,
  itemIn,
  keys,
  moveTo,
  open,
  press,
  selected,
} from './canvas';
import { openTestValues, status, treeItem } from './editor';

// See move-items.spec.ts: "box" is 40–160 × 40–120, "bound" is drawn at 240–360 × 40–120, and
// "stack" is 440–680 × 40–240, on an 800 × 480 screen.
const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));
// Dial.djson is shown by "left" and by "right"; see widget-canvas.spec.ts.
const widgets = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

expectNoConsoleErrors();
test.slow();
// Room for the whole screen at 100 %, where a pixel of the page is one of the dashboard.
test.use({ viewport: { width: 1600, height: 900 } });

async function openFull(page: Page) {
  await open(page, moving);
  await status(page).getByRole('button', { name: 'Zoom to 100%' }).click();
  await expect(status(page).getByLabel('Zoom level')).toHaveText('100%');
}

const guides = (page: Page) => page.getByRole('button', { name: /guide at/ });
const guide = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const ruler = (page: Page, side: 'top' | 'left') =>
  page.getByRole('button', {
    name: side === 'top' ? 'Add a horizontal guide' : 'Add a vertical guide',
  });
const rulers = (page: Page) => page.getByTestId('rulers');
const label = (page: Page) => page.getByTestId('guide-position');
const position = (page: Page) => page.getByTestId('move-position');
const lines = (page: Page) => page.getByTestId('snap-line');
const field = (page: Page) => page.getByRole('textbox', { name: 'Left of the guide' });
const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });

/** Presses the ruler and drags to the dashboard point, still holding. */
async function pull(page: Page, side: 'top' | 'left', x: number, y: number) {
  const box = await ruler(page, side).boundingBox();
  if (box === null) throw new Error('No ruler');
  const [across, down] = await at(page, x, y);
  await page.mouse.move(side === 'top' ? across : box.x + 8, side === 'top' ? box.y + 8 : down);
  await page.mouse.down();
  await moveTo(page, x, y);
}

async function addGuide(page: Page, side: 'top' | 'left', x: number, y: number) {
  await pull(page, side, x, y);
  await page.mouse.up();
  const name =
    side === 'top' ? `Horizontal guide at ${String(y)}` : `Vertical guide at ${String(x)}`;
  await expect(guide(page, name)).toBeVisible();
  await expect(guide(page, name)).not.toBeFocused();
}

/** The place of the guide's line on the page, along its axis. */
async function lineOf(page: Page, name: string) {
  const box = await guide(page, name).getByTestId('guide-line').boundingBox();
  if (box === null) throw new Error('No line');
  return box;
}

async function boxOf(page: Page, name: string) {
  const item = itemIn(await exported(page, 'Moving.djson'), name);
  return [item['Left'], item['Top'], item['Width'], item['Height']];
}

const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('Saved in this browser');

test('an item snaps to a guide dragged out; it is there after a reload and not in the export', async ({
  page,
}) => {
  await openFull(page);
  const before = await exported(page, 'Moving.djson');

  await pull(page, 'left', 203, 300);
  await expect(label(page)).toHaveText('Left 203');
  await page.mouse.up();
  await expect(label(page)).toHaveCount(0);
  await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
  await addGuide(page, 'top', 500, 283);
  expect(await exported(page, 'Moving.djson')).toBe(before);

  await saved(page);
  await page.reload();
  await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
  await expect(guide(page, 'Horizontal guide at 283')).toBeVisible();
  expect(await exported(page, 'Moving.djson')).toBe(before);

  // "box" with its left edge 3 px past one guide and its top 3 px short of the other.
  await press(page, 100, 80);
  await moveTo(page, 266, 320);
  await expect(position(page)).toHaveText('Left 203, Top 283');
  await expect(lines(page)).toHaveCount(2);
  await page.mouse.up();

  // Back to the ruler.
  await press(page, 203, 460);
  await moveTo(page, 100, 460);
  await expect(label(page)).toHaveText('Left 100');
  const edge = await rulers(page).boundingBox();
  if (edge === null) throw new Error('No rulers');
  await page.mouse.move(edge.x + 5, edge.y + 200);
  await expect(label(page)).toHaveText('Remove');
  await page.mouse.up();
  await expect(guides(page)).toHaveCount(1);
  await saved(page);
  await page.reload();
  await expect(guide(page, 'Horizontal guide at 283')).toBeVisible();
  await expect(guides(page)).toHaveCount(1);
});

test('guides do not make a dashboard one that was not exported', async ({ page }) => {
  await openFull(page);
  await addGuide(page, 'left', 203, 300);
  await page.getByLabel('Open a dashboard folder').setInputFiles(widgets);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(guides(page)).toHaveCount(0);
});

test('adding, moving and removing a guide are undone and redone in order with edits', async ({
  page,
}) => {
  await openFull(page);
  await addGuide(page, 'left', 203, 300);
  // Away from every line.
  await drag(page, [100, 80], [117, 313]);
  await expect(position(page)).toHaveCount(0);
  await press(page, 203, 460);
  await moveTo(page, 390, 460);
  await page.mouse.up();
  await guide(page, 'Vertical guide at 390').focus();
  await keys(page, 'Delete');
  await expect(guides(page)).toHaveCount(0);

  const shown = async () => {
    const names = await page.evaluate<string[]>(
      `[...document.querySelectorAll('[data-guide]')].map((one) => one.ariaLabel)`,
    );
    return [...names, (await boxOf(page, 'box'))[0]];
  };
  const states = [
    [40],
    ['Vertical guide at 203', 40],
    ['Vertical guide at 203', 57],
    ['Vertical guide at 390', 57],
    [57],
  ];
  for (const state of states.toReversed().slice(1)) {
    await keys(page, 'Control+z');
    await expect.poll(shown).toEqual(state);
  }
  for (const state of states.slice(1)) {
    await keys(page, 'Control+Shift+z');
    await expect.poll(shown).toEqual(state);
  }
});

test('Esc, a lost pointer and the ruler leave nothing behind; outside removes', async ({
  page,
}) => {
  await openFull(page);
  // Not a new one that is let go on the ruler, nor one dropped.
  await ruler(page, 'left').click();
  await pull(page, 'left', 300, 300);
  await keys(page, 'Escape');
  await expect(label(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(guides(page)).toHaveCount(0);

  await addGuide(page, 'left', 203, 300);
  for (const end of ['escape', 'lost'] as const) {
    await press(page, 203, 460);
    await moveTo(page, 300, 460);
    await expect(guide(page, 'Vertical guide at 300')).toBeVisible();
    // Neither undone nor deleted while it is dragged.
    await keys(page, 'Control+z', 'Delete');
    await expect(label(page)).toHaveText('Left 300');
    if (end === 'escape') await keys(page, 'Escape');
    else {
      await page.evaluate(`document.querySelector('[data-guide]').releasePointerCapture(1)`);
      await moveTo(page, 310, 460);
    }
    await expect(label(page)).toHaveCount(0);
    await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
    await page.mouse.up();
    await expect(guides(page)).toHaveCount(1);
    await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
  }

  const line = status(page);
  await press(page, 203, 460);
  const below = await line.boundingBox();
  if (below === null) throw new Error('No status line');
  await page.mouse.move(below.x + 300, below.y + 10, { steps: 4 });
  await expect(label(page)).toHaveText('Remove');
  await page.mouse.up();
  await expect(guides(page)).toHaveCount(0);
  // Only the adding and the removing are steps.
  await keys(page, 'Control+z');
  await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
  await keys(page, 'Control+z');
  await expect(guides(page)).toHaveCount(0);
  await keys(page, 'Control+z');
  await keys(page, 'Control+Shift+z');
  await expect(guide(page, 'Vertical guide at 203')).toBeVisible();
});

test('a double-click types the position; the keyboard adds, types and removes', async ({
  page,
}) => {
  await openFull(page);
  await addGuide(page, 'left', 203, 300);
  await page.mouse.dblclick(...(await at(page, 203, 460)));
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('203');
  await field(page).fill('wide');
  await keys(page, 'Enter');
  await expect(page.getByText('Type a number of pixels.')).toBeVisible();
  await field(page).fill('-20,6');
  await keys(page, 'Enter');
  await expect(field(page)).toHaveCount(0);
  await expect(guide(page, 'Vertical guide at -21')).toBeFocused();

  await keys(page, 'Enter');
  await expect(field(page)).toBeFocused();
  await field(page).fill('77');
  await keys(page, 'Escape');
  await expect(guide(page, 'Vertical guide at -21')).toBeFocused();
  await keys(page, 'Backspace');
  await expect(guides(page)).toHaveCount(0);

  await ruler(page, 'left').focus();
  await keys(page, 'Enter');
  await expect(field(page)).toHaveValue('400');
  await keys(page, 'Escape');
  await expect(guides(page)).toHaveCount(0);
  await ruler(page, 'left').focus();
  await keys(page, 'Enter');
  await expect(field(page)).toBeFocused();
  await field(page).fill('120');
  await keys(page, 'Enter');
  await expect(guide(page, 'Vertical guide at 120')).toBeFocused();
  // One step, with its position.
  await keys(page, 'Control+z');
  await expect(guides(page)).toHaveCount(0);
});

test('a click on a guide goes to what lies under it; a drag moves only the guide', async ({
  page,
}) => {
  await openFull(page);
  await addGuide(page, 'left', 100, 300);
  const line = guide(page, 'Vertical guide at 100');
  // It crosses "box".
  await click(page, 100, 80);
  await expect(selected(page)).toHaveCount(1);
  await expect(line).not.toBeFocused();
  await page.keyboard.down('Shift');
  await click(page, 100, 80);
  await page.keyboard.up('Shift');
  await expect(selected(page)).toHaveCount(0);

  // Dragged over the item and back where it was: not a click.
  await press(page, 100, 80);
  await moveTo(page, 130, 80);
  await expect(label(page)).toHaveText('Left 130');
  await moveTo(page, 100, 80);
  await page.mouse.up();
  await expect(label(page)).toHaveCount(0);
  await expect(selected(page)).toHaveCount(0);

  // What is selected stays so while a guide is dragged.
  await click(page, 100, 80);
  await press(page, 100, 300);
  await moveTo(page, 120, 300);
  await page.mouse.up();
  await expect(guide(page, 'Vertical guide at 120')).toBeVisible();
  await expect(selected(page)).toHaveCount(1);
  // Where nothing lies under it, a click selects nothing.
  await click(page, 120, 300);
  await expect(selected(page)).toHaveCount(0);

  // Over an item a double-click is the item's too.
  await page.mouse.dblclick(...(await at(page, 120, 80)));
  await expect(selected(page)).toHaveCount(1);
  await expect(field(page)).toHaveCount(0);
  await keys(page, 'Delete');
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveCount(0);
  await expect(guides(page)).toHaveCount(1);
});

test('with the keyboard, Delete removes the guide and not an item with it', async ({ page }) => {
  await openFull(page);
  await addGuide(page, 'left', 100, 300);
  await click(page, 60, 80);
  await expect(selected(page)).toHaveCount(1);
  await guide(page, 'Vertical guide at 100').focus();
  await keys(page, 'Delete');
  await expect(guides(page)).toHaveCount(0);
  await expect(treeItem(page, 'RectangleItem', 'box')).toBeVisible();
});

test('a guide takes a few pixels only, and none from handles and corners', async ({ page }) => {
  await openFull(page);
  await addGuide(page, 'left', 160, 300);
  const [x, y] = await at(page, 160, 80);
  // 6 screen pixels beside the line is the item, under it as if it were not there.
  await page.mouse.click(x - 6, y);
  await expect(selected(page)).toHaveCount(1);
  await expect(guide(page, 'Vertical guide at 160')).not.toBeFocused();

  // The right edge's handle lies on the guide.
  const handle = page.locator('[data-testid="resize-handle"][data-handle="e"]');
  await expect(handle).toBeVisible();
  await handle.hover();
  await page.mouse.down();
  await moveTo(page, 190, 80);
  await expect(position(page)).toHaveText('Width 150, Height 80');
  await keys(page, 'Escape');
  await page.mouse.up();

  // Just outside the corner, on the guide.
  const [cornerX, cornerY] = await at(page, 160, 120);
  await page.mouse.move(cornerX + 2, cornerY + 14);
  await page.mouse.down();
  await page.mouse.move(cornerX - 60, cornerY + 60, { steps: 5 });
  await expect(page.getByTestId('rotate-zone').first()).toBeAttached();
  await page.mouse.up();
  await expect(guide(page, 'Vertical guide at 160')).toBeVisible();
  const box = itemIn(await exported(page, 'Moving.djson'), 'box');
  expect(box['Rotation']).toBeGreaterThan(10);
});

test('resizing, drawing and Alt + drag snap to guides; Ctrl, the switch and hiding stop it', async ({
  page,
}) => {
  test.slow();
  await openFull(page);
  await addGuide(page, 'left', 203, 300);

  await click(page, 100, 80);
  const handle = page.locator('[data-testid="resize-handle"][data-handle="e"]');
  await expect(handle).toBeVisible();
  const resizeTo = async (text: string) => {
    await handle.hover();
    await page.mouse.down();
    await moveTo(page, 200, 80);
    await expect(position(page)).toHaveText(text);
    await keys(page, 'Escape');
    await page.mouse.up();
  };
  await resizeTo('Width 163, Height 80');
  await page.keyboard.down('Control');
  await resizeTo('Width 160, Height 80');
  await page.keyboard.up('Control');
  await keys(page, 'Shift+R');
  await expect(guides(page)).toHaveCount(0);
  await resizeTo('Width 160, Height 80');
  await keys(page, 'Shift+R');
  await expect(guides(page)).toHaveCount(1);
  await status(page).getByText('Snap', { exact: true }).click({ force: true });
  await resizeTo('Width 160, Height 80');
  await status(page).getByText('Snap', { exact: true }).click({ force: true });
  await resizeTo('Width 163, Height 80');

  await page.keyboard.down('Alt');
  await press(page, 100, 80);
  await moveTo(page, 266, 330);
  await expect(position(page)).toHaveText(/^Left 203/);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect((await boxOf(page, 'box'))[0]).toBe(40);
  await keys(page, 'Control+z');

  await keys(page, 'r');
  await expect(page.getByTestId('add-layer')).toBeVisible();
  await drag(page, [206, 303], [391, 419]);
  await expect(page.getByTestId('add-layer')).toHaveCount(0);
  await expect(selected(page)).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Left', exact: true })).toHaveValue('203');
});

test('rulers and guides are in dashboard pixels at every zoom and pan', async ({ page }) => {
  await openFull(page);
  await addGuide(page, 'left', 203, 300);
  await click(page, 100, 80);
  const extent = page.locator('[data-testid="ruler-extent"][data-axis="x"]');
  await expect(extent).toHaveAttribute('data-from', '40');
  await expect(extent).toHaveAttribute('data-to', '160');

  /** Where the dashboard's left edge and x = 100 are, by the selected outline of "box". */
  const scaleNow = async () => {
    await frame(page);
    const points = await selected(page).first().getAttribute('points');
    const [first = '', second = ''] = points?.split(' ') ?? [];
    const [from, to] = [first, second].map((point) => Number(point.split(',')[0]));
    if (from === undefined || to === undefined) throw new Error('No outline');
    const scale = (to - from) / 120;
    return { scale, left: from - 40 * scale };
  };
  const check = async () => {
    const { scale, left } = await scaleNow();
    const area = await rulers(page).boundingBox();
    const line = await lineOf(page, 'Vertical guide at 203');
    if (area === null) throw new Error('No rulers');
    expect(Math.abs(line.x - area.x - (left + 203 * scale))).toBeLessThanOrEqual(1);
    expect(line.width).toBe(1);
    expect(line.height).toBe(area.height);
    // Each number is 3 px right of its mark.
    const numbers = await page.evaluate<[number, number][]>(
      `[...document.querySelectorAll('[data-ruler="y"] text')]
        .map((one) => [Number(one.textContent), Number(one.getAttribute('x'))])`,
    );
    expect(numbers.length).toBeGreaterThan(2);
    for (const [value, x] of numbers) expect(x - 3).toBeCloseTo(left + value * scale, 3);
    expect(Number(await extent.getAttribute('x'))).toBeCloseTo(left + 40 * scale, 3);
    expect(Number(await extent.getAttribute('width'))).toBeCloseTo(120 * scale, 3);
  };
  await check();

  const level = status(page).getByLabel('Zoom level');
  await page.mouse.move(...(await at(page, 203, 200)));
  for (const [wheel, times] of [
    [-100, 5],
    [100, 9],
  ] as const) {
    for (let i = 0; i < times; i++) {
      const before = await level.textContent();
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, wheel);
      await page.keyboard.up('Control');
      await expect(level).not.toHaveText(before ?? '');
    }
    await check();
    const { left } = await scaleNow();
    await page.mouse.wheel(-30, 20);
    await expect.poll(async () => (await scaleNow()).left).toBeCloseTo(left + 30, 3);
    await check();
  }

  // Dragged at this zoom, it is still on whole dashboard pixels.
  const { scale } = await scaleNow();
  const line = await lineOf(page, 'Vertical guide at 203');
  await page.mouse.move(line.x, line.y + 300);
  await page.mouse.down();
  await page.mouse.move(line.x + 40, line.y + 300, { steps: 4 });
  await page.mouse.up();
  const to = 203 + Math.round(40 / scale);
  await expect(guide(page, `Vertical guide at ${String(to)}`)).toBeVisible();
});

test('Shift + R hides rulers and guides and is remembered; Preview shows neither', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, moving);
  await addGuide(page, 'left', 203, 300);
  await expect(page.getByRole('button', { name: 'Rectangle', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const drawn = await canvas(page).boundingBox();

  await keys(page, 'Shift+R');
  await expect(rulers(page)).toHaveCount(0);
  await expect(guides(page)).toHaveCount(0);
  await frame(page);
  expect(await canvas(page).boundingBox()).toEqual(drawn);
  await saved(page);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await expect(page.getByTestId('selection-layer')).toBeVisible();
  await expect(rulers(page)).toHaveCount(0);

  // Not from a text field, a menu or in Preview.
  await openTestValues(page);
  await page.getByRole('tab', { name: 'Properties' }).click();
  await click(page, 100, 80);
  const name = page.getByRole('textbox', { name: 'Left', exact: true });
  await name.focus();
  await keys(page, 'Shift+R', 'Escape');
  await expect(rulers(page)).toHaveCount(0);
  await page.mouse.click(...(await at(page, 100, 80)), { button: 'right' });
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await keys(page, 'Shift+R');
  await expect(rulers(page)).toHaveCount(0);
  await keys(page, 'Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await keys(page, 'Shift+R');
  await expect(rulers(page)).toBeAttached();
  await expect(guides(page)).toHaveCount(1);
  const preview = page.getByRole('button', { name: 'Preview' });
  await preview.click();
  await expect(rulers(page)).toHaveCount(0);
  await expect(guides(page)).toHaveCount(0);
  await keys(page, 'Shift+R');
  await preview.click();
  await expect(guides(page)).toHaveCount(1);
  await keys(page, 'r');
  await expect(page.getByTestId('add-layer')).toBeVisible();
  await expect(guides(page)).toHaveCount(1);
  // Out of the ruler while an item is to be drawn too.
  await pull(page, 'top', 500, 300);
  await page.mouse.up();
  await expect(guides(page)).toHaveCount(2);
});

test('the rulers cover neither the bar nor a notice nor the status line', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, moving);
  const area = await page.getByRole('region', { name: 'Canvas' }).boundingBox();
  const box = await rulers(page).boundingBox();
  expect(box).toEqual(area);
  // A fitted dashboard is all beside them.
  const drawn = await canvas(page).boundingBox();
  if (area === null || drawn === null) throw new Error('Not laid out');
  expect(drawn.x).toBeGreaterThanOrEqual(area.x + 16);
  expect(drawn.y).toBeGreaterThanOrEqual(area.y + 16);
  // Each is what is under its own middle and corners.
  const uncovered = (name: string) => `((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return [[left + 6, top + 6], [right - 6, bottom - 6], [left + 6, bottom - 6]].every(([x, y]) =>
      element.contains(document.elementFromPoint(x, y)));
  })(document.querySelector('${name}'))`;
  expect(await page.evaluate(uncovered('[aria-label="Add an item"]'))).toBe(true);
  expect(await page.evaluate(uncovered('[aria-label="Status"]'))).toBe(true);
  // A formula sets the position of "bound", so it does not go along: a locked item cannot be cut.
  await click(page, 100, 80);
  await keys(page, 'Control+Shift+L', 'Delete');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(uncovered('[role="alert"]'))).toBe(true);
});

test.describe('on a sharp display', () => {
  test.use({ deviceScaleFactor: 2 });

  test('a guide covers whole device pixels at any zoom', async ({ page }) => {
    await openFull(page);
    await addGuide(page, 'left', 203, 300);
    const level = status(page).getByLabel('Zoom level');
    await page.mouse.move(...(await at(page, 500, 300)));
    for (let i = 0; i < 4; i++) {
      const line = await lineOf(page, 'Vertical guide at 203');
      expect(line.x * 2).toBeCloseTo(Math.round(line.x * 2), 3);
      expect(line.width).toBe(1);
      const before = await level.textContent();
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -34);
      await page.keyboard.up('Control');
      await expect(level).not.toHaveText(before ?? '');
    }
  });
});

test('each screen has its own guides, a copy those of its original, a widget too', async ({
  page,
}) => {
  test.slow();
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(widgets);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 20_000 });
  await expect(rulers(page)).toBeAttached();
  const addTyped = async (value: string) => {
    await ruler(page, 'left').focus();
    await keys(page, 'Enter');
    await expect(field(page)).toBeFocused();
    await field(page).fill(value);
    await keys(page, 'Enter');
    await expect(guide(page, `Vertical guide at ${value}`)).toBeFocused();
  };
  await addTyped('11');

  const screens = nav(page).getByRole('list').first().getByRole('listitem');
  const count = await screens.count();
  await screens.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(screens).toHaveCount(count + 1);
  await expect(screens.nth(1).getByRole('button', { pressed: true })).toBeVisible();
  await expect(guide(page, 'Vertical guide at 11')).toBeVisible();
  await guide(page, 'Vertical guide at 11').focus();
  await keys(page, 'Delete');
  await expect(guides(page)).toHaveCount(0);
  await screens.first().getByRole('button').first().click();
  await expect(guide(page, 'Vertical guide at 11')).toBeVisible();
  // The copy and its guides are one step.
  await keys(page, 'Control+z');
  await keys(page, 'Control+z');
  await expect(screens).toHaveCount(count);
  await expect(guide(page, 'Vertical guide at 11')).toBeVisible();

  // The widget's screen has its own, whichever copy of the widget is opened.
  const dial = nav(page).getByRole('list', { name: 'Screens of Dial.djson' });
  await dial.getByRole('listitem').first().getByRole('button').first().click();
  await expect(guides(page)).toHaveCount(0);
  await addTyped('22');
  await saved(page);
  await page.reload();
  await expect(guide(page, 'Vertical guide at 11')).toBeVisible({ timeout: 20_000 });
  await dial.getByRole('listitem').first().getByRole('button').first().click();
  await expect(guide(page, 'Vertical guide at 22')).toBeVisible();
  await expect(guides(page)).toHaveCount(1);
});
