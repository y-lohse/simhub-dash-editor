import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { status, toggle, treeItem } from './editor';

// 800 × 480: "box" at 40,40 (120 × 80); "bound" at 200,40, whose Left formula puts it at 240; and
// the vertically stacking group "stack" at 440,40 holding "row", at 20 across it.
const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));
// See select-items.spec.ts.
const selection = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));
const revision = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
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
const position = (page: Page) => page.getByTestId('move-position');
const marker = (page: Page) => page.getByTestId('position-marker');

async function open(page: Page, folder = moving) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

const frame = (page: Page) =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');

/** Where a dashboard point of an 800 × 480 screen is on the page, while all of it is in view. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

async function click(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)));
}

async function press(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)));
  await page.mouse.down();
}

async function moveTo(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)), { steps: 5 });
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await press(page, ...from);
  await moveTo(page, ...to);
  await page.mouse.up();
}

async function keys(page: Page, ...pressed: string[]) {
  for (const key of pressed) await page.keyboard.press(key);
}

/** The first selected outline's corners, in CSS pixels of the canvas area. */
async function corners(page: Page): Promise<[number, number][]> {
  await frame(page);
  await frame(page);
  const points = await selected(page).first().getAttribute('points');
  if (points === null) throw new Error('No outline');
  return points.split(' ').map((point) => {
    const [x = NaN, y = NaN] = point.split(',').map(Number);
    return [x, y];
  });
}

/** Checks that every corner of the selected outline moved by `by` CSS pixels, within `tolerance`. */
async function expectMoved(
  page: Page,
  before: readonly [number, number][],
  by: [number, number],
  tolerance: number,
) {
  await expect
    .poll(async () => {
      const after = await corners(page);
      return Math.max(
        ...after.flatMap(([x, y], i) => [
          Math.abs(x - (before[i]?.[0] ?? NaN) - by[0]),
          Math.abs(y - (before[i]?.[1] ?? NaN) - by[1]),
        ]),
      );
    })
    .toBeLessThan(tolerance);
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The item named `name` in a dashboard's JSON text, at any depth. */
function itemIn(djson: string, name: string): Json {
  const find = (value: unknown): Json | undefined => {
    if (!isObject(value)) return undefined;
    if (value['Name'] === name && '$type' in value) return value;
    return Object.values(value)
      .map(find)
      .find((found) => found !== undefined);
  };
  const found = find(JSON.parse(djson.replace(/^\uFEFF/, '')));
  if (found === undefined) throw new Error(`No item ${name}`);
  return found;
}

async function exported(page: Page, file: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith(file));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error(`No ${file} in the export`);
  return strFromU8(bytes);
}

async function expectPosition(page: Page, name: string, left: number, top: number) {
  const item = itemIn(await exported(page, 'Moving.djson'), name);
  expect([item['Left'], item['Top']]).toEqual([left, top]);
}

test('a drag moves an item, shows where it is and is one undo step', async ({ page }) => {
  await open(page);
  await press(page, 100, 80);
  await moveTo(page, 150, 130);
  await expect(position(page)).toHaveText('Left 90, Top 90');
  await moveTo(page, 200, 180);
  await expect(position(page)).toHaveText('Left 140, Top 140');
  await page.mouse.up();
  await expect(position(page)).toHaveCount(0);
  await expectPosition(page, 'box', 140, 140);
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 40, 40);
  await keys(page, 'Control+Shift+Z');
  await expectPosition(page, 'box', 140, 140);
});

test('Esc during a drag puts the item back, leaving the selection and no step', async ({
  page,
}) => {
  await open(page);
  await drag(page, [100, 80], [110, 80]);
  await press(page, 110, 80);
  await moveTo(page, 300, 300);
  await keys(page, 'Escape');
  await expect(position(page)).toHaveCount(0);
  await moveTo(page, 350, 300);
  await page.mouse.up();
  await expect(selected(page)).toHaveAttribute('data-path', '0');
  await expectPosition(page, 'box', 50, 40);
  // The one step is the first drag's.
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 40, 40);
});

test('undo keys wait for the drag to end; a short movement is a click', async ({ page }) => {
  await open(page);
  await drag(page, [100, 80], [110, 80]);
  await press(page, 110, 80);
  await moveTo(page, 130, 80);
  await keys(page, 'Control+z', 's');
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  await expect(position(page)).toHaveText('Left 70, Top 40');
  await moveTo(page, 140, 80);
  await page.mouse.up();
  await expectPosition(page, 'box', 80, 40);

  const [x, y] = await at(page, 140, 80);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y + 2);
  await page.mouse.up();
  await expectPosition(page, 'box', 80, 40);
});

test('the arrows move by 1 px, with Shift by 10, and a run of them is one step', async ({
  page,
}) => {
  await open(page);
  await click(page, 100, 80);
  await keys(page, 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowLeft');
  await expectPosition(page, 'box', 32, 51);
  // The pause that ends a run.
  await page.waitForTimeout(1100);
  await keys(page, 'ArrowUp');
  await expectPosition(page, 'box', 32, 50);
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 32, 51);
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 40, 40);
  // A press after an undo starts from what is there.
  await keys(page, 'ArrowRight');
  await expectPosition(page, 'box', 41, 40);
});

test('the arrows leave the list, menus, sliders and Preview alone', async ({ page }) => {
  await open(page);
  await treeItem(page, 'RectangleItem', 'box').click();
  await keys(page, 'ArrowDown', 'ArrowUp', 'ArrowRight');
  await page.getByRole('separator').first().focus();
  await keys(page, 'ArrowLeft', 'ArrowRight');
  await page.getByRole('radio', { name: 'Live' }).focus();
  await keys(page, 'ArrowRight', 'ArrowLeft');
  await page.getByRole('button', { name: 'File' }).click();
  // The menu is put in the page after the click; a key before that would reach the item.
  await expect(page.getByRole('menu')).toBeVisible();
  await keys(page, 'ArrowDown', 'ArrowRight', 'Escape');
  await page.getByRole('button', { name: 'Preview' }).click();
  await keys(page, 'ArrowRight');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expectPosition(page, 'box', 40, 40);
});

test('ƒ marks a formula, which holds its direction in live mode only', async ({ page }) => {
  await open(page);
  await click(page, 300, 80);
  await expect(marker(page)).toHaveText('ƒ');
  const box = await marker(page).boundingBox();
  if (box === null) throw new Error('No marker');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('tooltip')).toHaveText(
    'A formula sets Left, so moving cannot change it.',
  );
  // The mark takes no press from the item.
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 80, { steps: 5 });
  await expect(position(page)).toHaveText(/^Left fixed, Top \d+$/);
  await keys(page, 'Escape');
  await page.mouse.up();

  await drag(page, [300, 80], [330, 110]);
  await keys(page, 'ArrowRight');
  await expectPosition(page, 'bound', 200, 70);

  await keys(page, 's');
  await expect(marker(page)).toHaveText('ƒ');
  await drag(page, [260, 110], [290, 140]);
  await expectPosition(page, 'bound', 230, 100);
  expect(itemIn(await exported(page, 'Moving.djson'), 'bound')['Bindings']).toEqual(
    itemIn(readFileSync(`${moving}/Moving.djson`, 'utf8'), 'bound')['Bindings'],
  );
});

test('one blocked item blocks several; a stacked child names its group', async ({ page }) => {
  await open(page);
  await click(page, 100, 80);
  await page.keyboard.down('Shift');
  await click(page, 300, 80);
  await page.keyboard.up('Shift');
  await drag(page, [100, 80], [130, 100]);
  await expect(selected(page)).toHaveCount(2);
  await expectPosition(page, 'box', 40, 60);
  await expectPosition(page, 'bound', 200, 60);
  // A plain click on one of them selects just that one.
  await click(page, 100, 100);
  await expect(selected(page)).toHaveCount(1);

  // Inside the group, the child moves, not the group.
  await click(page, 500, 70);
  await page.mouse.dblclick(...(await at(page, 500, 70)));
  await expect(selected(page)).toHaveAttribute('data-path', '2.0');
  await expect(marker(page)).toHaveText('▣');
  await expect(marker(page)).toHaveAccessibleName(
    'The group “stack” lines this item up, so moving cannot change its Top.',
  );
  await drag(page, [500, 70], [530, 120]);
  await expectPosition(page, 'row', 50, 0);
  await expectPosition(page, 'stack', 440, 40);
});

test('a drag follows the pointer when zoomed, in a turned group, with Shift on the screen', async ({
  page,
}) => {
  await open(page, selection);
  await treeItem(page, 'GroupItem', 'cluster').click();
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await treeItem(page, 'RectangleItem', 'needle').click();
  // At the centre of "needle", 30 left of and 25 above the group's, before the group's turn.
  const needle = [540 - 30 * 0.866 + 25 * 0.5, 140 - 30 * 0.5 - 25 * 0.866] as const;
  await click(page, 760, 20);
  await treeItem(page, 'RectangleItem', 'needle').click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Fit' }).click();
  const [x, y] = await at(page, ...needle);
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -40);
  await page.keyboard.up('Control');
  const before = await corners(page);
  const zoom = await status(page).getByLabel('Zoom level').textContent();
  const scale = Number(zoom?.replace('%', '')) / 100;
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 37, { steps: 7 });
  // Within the whole pixels of the written position.
  await expectMoved(page, before, [90, 37], scale + 0.5);
  await page.keyboard.down('Shift');
  await expectMoved(page, before, [90, 0], scale + 0.5);
  await page.keyboard.up('Shift');
  await expectMoved(page, before, [90, 37], scale + 0.5);
  await page.mouse.up();
  await expect(selected(page)).toHaveAttribute('data-path', '2.0');
});

test('dragging selects first; a layer copy and an unknown item follow the pointer', async ({
  page,
}) => {
  await open(page, selection);
  await click(page, 60, 60);
  // On the second copy of the layer "rows".
  await press(page, 60, 365);
  await moveTo(page, 90, 385);
  await expect(selected(page)).toHaveAttribute('data-path', '3');
  await expect(position(page)).toHaveText('Left 70, Top 320');
  await page.mouse.up();
  const rows = await exported(page, 'Selection.djson');
  expect([itemIn(rows, 'row')['Left'], itemIn(rows, 'row')['Top']]).toEqual([70, 320]);

  await press(page, 360, 410);
  await moveTo(page, 380, 400);
  await page.mouse.up();
  await expect(selected(page)).toHaveAttribute('data-path', '6');
  const dial = itemIn(await exported(page, 'Selection.djson'), 'dial');
  const original = itemIn(readFileSync(`${selection}/Selection.djson`, 'utf8'), 'dial');
  expect(dial).toEqual({
    ...original,
    Left: Number(original['Left']) + 20,
    Top: Number(original['Top']) - 10,
  });
});

test('Revision Endurance: "pit lap" moves only vertically in live mode, both ways in static', async ({
  page,
}) => {
  // The largest dashboard, computed live, and several exports of it.
  test.slow();
  await open(page, revision);
  const original = itemIn(readFileSync(`${revision}/Revision Endurance.djson`, 'utf8'), 'pit lap');
  const written = async () => {
    const item = itemIn(await exported(page, 'Revision Endurance.djson'), 'pit lap');
    expect(item['Bindings']).toEqual(original['Bindings']);
    return [item['Left'], item['Top']];
  };
  await toggle(treeItem(page, 'Layer', 'stints view'));
  await treeItem(page, 'TextItem', 'pit lap').click();
  const dragSelected = async (dx: number, dy: number) => {
    const area = await page.getByTestId('selection-layer').boundingBox();
    if (area === null) throw new Error('Not laid out');
    const points = await corners(page);
    const [[left, top] = [NaN, NaN], , [right, bottom] = [NaN, NaN]] = points;
    // Other items lie over parts of it: a point where a click would select nothing else.
    let x = NaN;
    let y = NaN;
    for (const [across, down] of [
      [0.5, 0.5],
      [0.1, 0.5],
      [0.9, 0.5],
      [0.5, 0.1],
      [0.5, 0.9],
      [0.1, 0.1],
      [0.1, 0.9],
    ] as const) {
      x = area.x + left + (right - left) * across;
      y = area.y + top + (bottom - top) * down;
      await page.mouse.move(x, y);
      await frame(page);
      if ((await page.getByTestId('hover-outline').count()) === 0) break;
    }
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };

  // The file locks the layer it is in.
  await expect(marker(page)).toHaveText('⊘');
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'ArrowUp');
  expect(await written()).toEqual([547, 659]);
  await page.getByRole('button', { name: 'Unlock stints view', exact: true }).click();

  await expect(marker(page)).toHaveText('ƒ');
  await dragSelected(60, -40);
  await keys(page, 'ArrowRight');
  await expect(selected(page)).toHaveAttribute('data-path', '5.7');
  const [left, top] = await written();
  expect(left).toBe(547);
  expect(top).toBeLessThan(659);

  await keys(page, 's');
  await dragSelected(60, -40);
  const moved = await written();
  expect(moved[0]).toBeGreaterThan(547);
  expect(moved[1]).toBeLessThan(Number(top));
  await keys(page, 'ArrowRight');
  expect((await written())[0]).toBe(Number(moved[0]) + 1);
});

test('a drag ends cleanly: outside the window, on a lost pointer, on another edit', async ({
  page,
}) => {
  await open(page);
  // Released outside the window.
  await press(page, 100, 80);
  await page.mouse.move(-20, -20, { steps: 3 });
  await page.mouse.up();
  await expect(position(page)).toHaveCount(0);
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 40, 40);

  await press(page, 100, 80);
  await moveTo(page, 120, 80);
  // The mouse is pointer 1.
  await page.evaluate(
    `document.querySelector('[data-testid="selection-layer"]').releasePointerCapture(1)`,
  );
  await moveTo(page, 160, 80);
  await expect(position(page)).toHaveCount(0);
  await page.mouse.up();
  await expectPosition(page, 'box', 60, 40);

  const width = page.getByLabel('Inspected item').getByRole('textbox', { name: 'Width' });
  await press(page, 120, 80);
  await moveTo(page, 130, 80);
  await width.fill('90');
  await width.blur();
  await expect(position(page)).toHaveCount(0);
  await moveTo(page, 200, 80);
  await page.mouse.up();
  const item = itemIn(await exported(page, 'Moving.djson'), 'box');
  expect([item['Left'], item['Width']]).toEqual([70, 90]);
});

test('a text field keeps the arrows; a value typed there counts before a drag', async ({
  page,
}) => {
  await open(page);
  await click(page, 100, 80);
  const left = page.getByLabel('Inspected item').getByRole('textbox', { name: 'Left' });
  await left.fill('50');
  await keys(page, 'ArrowLeft', 'ArrowUp');
  await expect(left).toHaveValue('50');
  await drag(page, [100, 80], [110, 90]);
  await expectPosition(page, 'box', 60, 50);
});

const lock = (page: Page, name: string) =>
  page.getByRole('button', { name: `Lock ${name}`, exact: true }).click();
/** Leaves the list, which keeps the arrow keys to itself. */
const blur = (page: Page) => page.evaluate('document.activeElement.blur()');

test('a locked item is outlined but moves with neither mouse nor arrows', async ({ page }) => {
  await open(page);
  await lock(page, 'box');
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(marker(page)).toHaveText('⊘');
  await blur(page);
  await keys(page, 'ArrowRight', 'Shift+ArrowDown');
  await expectPosition(page, 'box', 40, 40);
  // A drag that starts on it draws a box.
  await press(page, 100, 80);
  await moveTo(page, 130, 100);
  await expect(page.getByTestId('selection-box')).toBeVisible();
  await expect(position(page)).toHaveCount(0);
  await page.mouse.up();
  await expectPosition(page, 'box', 40, 40);
});

test('one locked item blocks all that move with it', async ({ page }) => {
  await open(page);
  await lock(page, 'box');
  await treeItem(page, 'RectangleItem', 'box').click();
  await treeItem(page, 'RectangleItem', 'bound').click({ modifiers: ['ControlOrMeta'] });
  await expect(marker(page).and(page.locator('[data-path="0"]'))).toHaveAccessibleName(
    "It is locked, by its own padlock or a container's, so it cannot be moved.",
  );
  await blur(page);
  await keys(page, 'ArrowRight', 'ArrowDown');
  await press(page, 300, 80);
  await moveTo(page, 340, 140);
  await expect(position(page)).toHaveText('Left fixed, Top fixed');
  await page.mouse.up();
  await expect(selected(page)).toHaveCount(2);
  await expectPosition(page, 'box', 40, 40);
  await expectPosition(page, 'bound', 200, 40);
});

test('a locked item stops its layer, and goes along with its group', async ({ page }) => {
  await open(page, selection);
  await toggle(treeItem(page, 'Layer', 'rows'));
  await lock(page, 'row');
  await toggle(treeItem(page, 'GroupItem', 'cluster'));
  await lock(page, 'needle');
  const written = async (name: string) => {
    const item = itemIn(await exported(page, 'Selection.djson'), name);
    return [item['Left'], item['Top']];
  };

  await treeItem(page, 'Layer', 'rows').click({ position: { x: 60, y: 8 } });
  await expect(marker(page)).toHaveText('⊘');
  await blur(page);
  await keys(page, 'ArrowRight');
  const mark = await written('mark');
  expect(await written('row')).toEqual([40, 300]);

  await treeItem(page, 'GroupItem', 'cluster').click({ position: { x: 60, y: 8 } });
  await blur(page);
  await keys(page, 'ArrowRight');
  expect(await written('cluster')).toEqual([421, 60]);
  expect(await written('needle')).toEqual([40, 40]);
  expect(await written('mark')).toEqual(mark);
  const original = itemIn(readFileSync(`${selection}/Selection.djson`, 'utf8'), 'mark');
  expect(mark).toEqual([original['Left'], original['Top']]);
});
