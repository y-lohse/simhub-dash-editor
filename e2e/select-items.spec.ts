import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { items, openProblems, openTestValues, toggle, treeItem } from './editor';

// The fixture is 800 × 480. Screen "Race", back to front: 0 "panel" and 1 "front", which overlap;
// 2 "cluster", a group turned by 30° about (540, 140) holding 2.0 "needle", turned by 20° itself,
// and 2.1 "inner", a group holding 2.1.0 "dot"; 3 "rows", a layer drawn three times, 50 apart,
// holding 3.0 "row" and 3.1 "mark"; 4 "ghost", hidden by its formula; 5 "gauge", a widget showing
// the second screen of Gauge.djson; 6 "dial", of an unsupported type. On screen "Moving", "mover"
// jumps between two places every 0.4 s, and "blinker" is in the hidden half of its blink.
const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));
const inspector = fileURLToPath(new URL('./fixtures/Inspector', import.meta.url));

// Counts draws of the screen canvas: each draw sizes its bitmap.
const instrument = `
  window.screenDraws = 0;
  const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
    get() { return width.get.call(this); },
    set(value) {
      if (this.getAttribute('aria-label') === 'Screen preview') window.screenDraws++;
      width.set.call(this, value);
    },
  });
`;
const draws = (page: Page) => page.evaluate<number>('window.screenDraws');

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const selected = (page: Page) => page.getByTestId('selected-outline');
const hovered = (page: Page) => page.getByTestId('hover-outline');

async function open(page: Page, folder = fixture) {
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

/** Where a dashboard point is on the page. The whole screen must be in view. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

async function click(page: Page, x: number, y: number, key?: 'Shift' | 'ControlOrMeta') {
  const point = await at(page, x, y);
  if (key !== undefined) await page.keyboard.down(key);
  await page.mouse.click(...point);
  if (key !== undefined) await page.keyboard.up(key);
}

async function doubleClick(page: Page, x: number, y: number) {
  await page.mouse.dblclick(...(await at(page, x, y)));
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...to)), { steps: 5 });
}

/** Checks that the canvas outlines exactly these items, and that the list has the same selected. */
async function expectSelected(page: Page, ...paths: string[]) {
  const sorted = [...paths].sort();
  const attributes = (selector: string, name: string) =>
    page.evaluate<string[]>(
      `[...document.querySelectorAll('${selector}')].map((e) => e.getAttribute('${name}')).sort()`,
    );
  await expect
    .poll(() => attributes('[data-testid="selected-outline"]', 'data-path'))
    .toEqual(sorted);
  await expect
    .poll(() => attributes('[role="treeitem"][aria-selected="true"]', 'data-value'))
    .toEqual(sorted);
}

/** The outline's corners in dashboard pixels. */
async function corners(page: Page, outline: ReturnType<typeof selected>) {
  const [left, top] = await at(page, 0, 0);
  const [right] = await at(page, 800, 0);
  const area = await page.getByTestId('selection-layer').boundingBox();
  const points = await outline.getAttribute('points');
  if (area === null || points === null) throw new Error('No outline');
  return points.split(' ').map((point) =>
    point.split(',').map((value, axis) => {
      const start = axis === 0 ? left - area.x : top - area.y;
      return ((Number(value) - start) / (right - left)) * 800;
    }),
  );
}

/**
 * Checks the corners of the only outline. The canvas lies on whole device pixels, which the outline
 * does not need to, so they differ by up to a pixel.
 */
async function expectCorners(page: Page, expected: number[][]) {
  const found = await corners(page, selected(page));
  expect(found).toHaveLength(expected.length);
  const off = found.flatMap((corner, i) =>
    corner.map((value, axis) => Math.abs(value - (expected[i]?.[axis] ?? NaN))),
  );
  expect(Math.max(...off), JSON.stringify(found)).toBeLessThan(1);
}

const PANEL = [
  [40, 40],
  [240, 40],
  [240, 160],
  [40, 160],
];

test('a click selects the outermost item, a double-click goes one level inside', async ({
  page,
}) => {
  await open(page);
  // Where "front" covers "panel".
  await click(page, 200, 130);
  await expectSelected(page, '1');
  await click(page, 60, 60);
  await expectSelected(page, '0');

  // "dot" is at (145, 115) in the group: 25 right of and 35 below its centre, before its turn.
  const dot = [540 + 25 * 0.866 - 35 * 0.5, 140 + 25 * 0.5 + 35 * 0.866] as const;
  await click(page, ...dot);
  await expectSelected(page, '2');
  await doubleClick(page, ...dot);
  await expectSelected(page, '2.1');
  await doubleClick(page, ...dot);
  await expectSelected(page, '2.1.0');
  // A click stays on the level of the selection, and leaves it for an item outside.
  await click(page, 60, 60);
  await expectSelected(page, '0');

  await click(page, ...dot, 'ControlOrMeta');
  await expectSelected(page, '2.1.0');
  await page.keyboard.press('Escape');
  await expectSelected(page, '2.1');
  await page.keyboard.press('Escape');
  await expectSelected(page, '2');
  await page.keyboard.press('Escape');
  await expectSelected(page);
  await click(page, ...dot);
  await click(page, 760, 20);
  await expectSelected(page);
});

test('Shift + click adds and removes, Cmd/Ctrl + A selects the current level', async ({ page }) => {
  await open(page);
  await click(page, 60, 60);
  await click(page, 270, 190, 'Shift');
  await expectSelected(page, '0', '1');
  await expect(page.getByText('2 items selected.')).toBeVisible();
  await click(page, 60, 60, 'Shift');
  await expectSelected(page, '1');
  await click(page, 760, 20, 'Shift');
  await expectSelected(page, '1');
  // An item of another container starts a new selection.
  await page.keyboard.down('Shift');
  await click(page, 60, 315, 'ControlOrMeta');
  await page.keyboard.up('Shift');
  await expectSelected(page, '3.0');

  await page.keyboard.press('ControlOrMeta+a');
  await expectSelected(page, '3.0', '3.1');
  await page.keyboard.press('Escape');
  await expectSelected(page, '3');
  await page.keyboard.press('ControlOrMeta+a');
  await expectSelected(page, '0', '1', '2', '3', '4', '5', '6');
});

test('dragging from an empty place selects what the box touches', async ({ page }) => {
  await open(page);
  await drag(page, [20, 20], [170, 110]);
  await expect(page.getByTestId('selection-box')).toBeVisible();
  // Before the pointer is released, too.
  await expectSelected(page, '0', '1');
  await page.mouse.move(...(await at(page, 100, 60)));
  await expectSelected(page, '0');
  await page.mouse.up();
  await expect(page.getByTestId('selection-box')).toHaveCount(0);
  await expectSelected(page, '0');

  // Beside the turned group, inside the box around it; then "mark" in the layer's last copy.
  await drag(page, [410, 20], [425, 40]);
  await page.mouse.up();
  await expectSelected(page);
  await drag(page, [250, 440], [230, 420]);
  await page.mouse.up();
  await expectSelected(page, '3');

  await click(page, 60, 60);
  await page.keyboard.down('Shift');
  await drag(page, [250, 440], [230, 420]);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expectSelected(page, '0', '3');
});

test('a click on a copy of a repeated layer selects the original', async ({ page }) => {
  await open(page);
  await click(page, 60, 415);
  await expectSelected(page, '3');
  // Around "row" and "mark" of the original.
  await expectCorners(page, [
    [40, 300],
    [240, 300],
    [240, 330],
    [40, 330],
  ]);
  await doubleClick(page, 60, 415);
  await expectSelected(page, '3.0');
});

test('an item hidden by its formula, selected in the list, shows a dashed outline', async ({
  page,
}) => {
  await open(page);
  await click(page, 610, 330);
  await expectSelected(page);
  await treeItem(page, 'RectangleItem', 'ghost').click();
  await expectSelected(page, '4');
  await expect(selected(page)).toHaveAttribute('stroke-dasharray', /\d/);
  await expectCorners(page, [
    [560, 300],
    [660, 300],
    [660, 360],
    [560, 360],
  ]);
  await treeItem(page, 'RectangleItem', 'panel').click();
  await expectSelected(page, '0');
  await expect(selected(page)).not.toHaveAttribute('stroke-dasharray', /./);
});

test('static mode selects what the file writes, and keeps the selection', async ({ page }) => {
  await open(page);
  await click(page, 60, 60);
  await page.keyboard.press('s');
  await expect(page.getByRole('radio', { name: 'Static' })).toBeChecked();
  await expectSelected(page, '0');
  // Only its formula hides "ghost".
  await click(page, 610, 330);
  await expectSelected(page, '4');
  await expect(selected(page)).not.toHaveAttribute('stroke-dasharray', /./);
  await page.keyboard.press('s');
  await expect(selected(page)).toHaveAttribute('stroke-dasharray', /\d/);
  await expectSelected(page, '4');
});

test('Esc closes an open menu, and only that', async ({ page }) => {
  await open(page);
  await click(page, 60, 60);
  await page.getByRole('button', { name: 'File' }).click();
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expectSelected(page, '0');
});

test('the list selects several items, of one container', async ({ page }) => {
  await open(page);
  await treeItem(page, 'RectangleItem', 'panel').click();
  await treeItem(page, 'RectangleItem', 'ghost').click({ modifiers: ['Shift'] });
  await expectSelected(page, '0', '1', '2', '3', '4');
  await treeItem(page, 'RectangleItem', 'front').click({ modifiers: ['ControlOrMeta'] });
  await expectSelected(page, '0', '2', '3', '4');
  await toggle(treeItem(page, 'Layer', 'rows'));
  await treeItem(page, 'RectangleItem', 'mark').click({ modifiers: ['Shift'] });
  await expectSelected(page, '3.1');
  await treeItem(page, 'RectangleItem', 'panel').click({ modifiers: ['ControlOrMeta'] });
  await expectSelected(page, '0');
});

test('hovering outlines what a click would select, without drawing the screen again', async ({
  page,
}) => {
  await open(page);
  await page.mouse.move(...(await at(page, 760, 20)));
  const before = await draws(page);
  await page.mouse.move(...(await at(page, 527, 103)), { steps: 20 });
  await expect(hovered(page)).toHaveAttribute('data-path', '2');
  // Without moving the pointer: "needle" is under it.
  await page.keyboard.down('ControlOrMeta');
  await expect(hovered(page)).toHaveAttribute('data-path', '2.0');
  await page.keyboard.up('ControlOrMeta');
  await expect(hovered(page)).toHaveAttribute('data-path', '2');
  await click(page, 527, 103);
  await expectSelected(page, '2');
  await expect(hovered(page)).toHaveCount(0);
  await page.mouse.move(...(await at(page, 60, 60)), { steps: 20 });
  await expect(hovered(page)).toHaveAttribute('data-path', '0');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Escape');
  await expectSelected(page);
  expect(await draws(page)).toBe(before);
  await page.getByRole('button', { name: 'Zoom in' }).hover();
  await expect(hovered(page)).toHaveCount(0);
});

test('outlines and clicks stay right when zoomed and panned; Space + drag pans', async ({
  page,
}) => {
  await open(page);
  await click(page, 60, 60);
  await expectCorners(page, PANEL);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.keyboard.down('Space');
  // From an item, which a press would otherwise select.
  await drag(page, [270, 190], [400, 250]);
  await page.mouse.up();
  // And from an empty place, where it would otherwise draw a box.
  await drag(page, [760, 20], [700, 30]);
  await expect(page.getByTestId('selection-box')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expectSelected(page, '0');
  await expectCorners(page, PANEL);
  await click(page, 270, 190);
  await expectSelected(page, '1');
  await page.mouse.wheel(40, 30);
  await click(page, 60, 60);
  await expectSelected(page, '0');
  await expectCorners(page, PANEL);
});

test('the outline follows a moving item; a blinking item is hit while hidden', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Moving' }).click();
  await treeItem(page, 'RectangleItem', 'mover').click();
  const lefts = new Set<number>();
  await expect
    .poll(async () => {
      lefts.add(Math.round((await corners(page, selected(page)))[0]?.[0] ?? NaN));
      return [...lefts].sort();
    })
    .toEqual([100, 300]);
  await click(page, 120, 320);
  await expectSelected(page, '1');
  await expect(selected(page)).not.toHaveAttribute('stroke-dasharray', /./);
});

test('double-clicking a widget shows the screen it shows, for editing', async ({ page }) => {
  await open(page);
  await click(page, 730, 410);
  await expectSelected(page, '5');
  await doubleClick(page, 730, 410);
  await expect(page.getByRole('button', { name: 'High', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(treeItem(page, 'RectangleItem', 'high')).toBeVisible();
  await expectSelected(page);
  // The canvas follows the screen the item shows.
  await expect(page.getByRole('switch', { name: /auto/i })).toBeChecked();
});

test('an item of an unsupported type can be selected', async ({ page }) => {
  await open(page);
  await click(page, 360, 410);
  await expectSelected(page, '6');
});

test('Preview selects nothing and keeps the selection', async ({ page }) => {
  await open(page);
  await click(page, 60, 60);
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('selection-layer')).toHaveCount(0);
  await click(page, 270, 190);
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expectSelected(page, '0');
  // Esc leaves Preview, and only that.
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('selection-layer')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expectSelected(page, '0');
});

test('the shortcuts listen once, however often the screen renders', async ({ page }) => {
  // Listening again during a key press would lose that press.
  await page.addInitScript(`
    window.keyListeners = 0;
    const add = window.addEventListener;
    window.addEventListener = function (type, ...rest) {
      if (type === 'keydown') window.keyListeners++;
      return add.call(this, type, ...rest);
    };
  `);
  await open(page);
  await page.getByRole('button', { name: 'Moving' }).click();
  await treeItem(page, 'RectangleItem', 'mover').click();
  await expect(selected(page)).toHaveCount(1);
  const listeners = await page.evaluate<number>('window.keyListeners');
  expect(listeners).toBeGreaterThan(0);
  const drawn = await draws(page);
  await expect.poll(() => draws(page)).toBeGreaterThan(drawn + 4);
  expect(await page.evaluate('window.keyListeners')).toBe(listeners);
});

test('a text field keeps its keys', async ({ page }) => {
  await open(page);
  await click(page, 60, 60);
  await treeItem(page, 'RectangleItem', 'panel').dblclick();
  const name = items(page).getByRole('textbox');
  await expect(name).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await expectSelected(page, '0');
  await page.keyboard.press('Escape');
  await expect(name).toHaveCount(0);
  await expectSelected(page, '0');
});

test('a click on a problem selects its item on the canvas too', async ({ page }) => {
  await open(page, inspector);
  await openProblems(page);
  await openTestValues(page);
  await page
    .getByRole('region', { name: 'Formula problems' })
    .getByRole('button', { name: /TextItem "broken"/ })
    .click();
  await expect(treeItem(page, 'TextItem', 'broken')).toHaveAttribute('aria-selected', 'true');
  const path = await treeItem(page, 'TextItem', 'broken').getAttribute('data-value');
  await expectSelected(page, path ?? '');
});
