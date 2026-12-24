import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  click,
  corners,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  moveTo,
  open,
  press,
} from './canvas';
import { status } from './editor';

// See move-items.spec.ts: "box" is 40–160 × 40–120, "bound" is drawn at 240–360 × 40–120, and
// "stack" is 440–680 × 40–240, on an 800 × 480 screen.
const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));

expectNoConsoleErrors();

const position = (page: Page) => page.getByTestId('move-position');
const lines = (page: Page) => page.getByTestId('snap-line');
const snapSwitch = (page: Page) => status(page).getByRole('switch', { name: 'Snap' });

/** The shown lines, as their axis and position. */
async function shown(page: Page) {
  const all = await lines(page).all();
  const read = all.map(async (line) => {
    const [axis, at] = await Promise.all(
      ['data-axis', 'data-at'].map((name) => line.getAttribute(name)),
    );
    return `${String(axis)} ${String(at)}`;
  });
  return (await Promise.all(read)).sort();
}

async function boxOf(page: Page, name: string) {
  const item = itemIn(await exported(page, 'Moving.djson'), name);
  return [item['Left'], item['Top'], item['Width'], item['Height']];
}

test('a drag lands on other items’ edges, not while Cmd or Ctrl is held', async ({ page }) => {
  await open(page, moving);
  await press(page, 100, 80);
  // The right edge 3 px past "bound", the top 3 px short of the bottom of "stack".
  await moveTo(page, 183, 277);
  await expect(position(page)).toHaveText('Left 120, Top 240');
  await expect.poll(() => shown(page)).toEqual(['x 240', 'y 240']);
  await expect(lines(page).first()).toHaveAttribute('stroke-width', '1');

  // Pressed and released without moving the pointer.
  for (const key of ['Control', 'Meta']) {
    await page.keyboard.down(key);
    await expect(position(page)).toHaveText('Left 123, Top 237');
    await expect(lines(page)).toHaveCount(0);
    await page.keyboard.up(key);
    await expect(position(page)).toHaveText('Left 120, Top 240');
  }

  await page.mouse.up();
  await expect(lines(page)).toHaveCount(0);
  expect(await boxOf(page, 'box')).toEqual([120, 240, 120, 80]);
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);

  // Held from the start.
  await page.keyboard.down('Control');
  await press(page, 100, 80);
  await moveTo(page, 183, 277);
  await expect(position(page)).toHaveText('Left 123, Top 237');
  await expect(lines(page)).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Control');
  expect(await boxOf(page, 'box')).toEqual([123, 237, 120, 80]);
  // Arrow keys step past the line 3 px away.
  await keys(page, 'ArrowRight');
  expect(await boxOf(page, 'box')).toEqual([124, 237, 120, 80]);
});

test('Shift and a formula keep their direction from snapping; Esc ends the lines', async ({
  page,
}) => {
  await open(page, moving);
  await press(page, 100, 80);
  await page.keyboard.down('Shift');
  await moveTo(page, 183, 85);
  // Level with "bound" along y, which Shift holds: no line for that.
  await expect(position(page)).toHaveText('Left 120, Top 40');
  await expect.poll(() => shown(page)).toEqual(['x 240']);
  await keys(page, 'Escape');
  await expect(lines(page)).toHaveCount(0);
  await page.keyboard.up('Shift');
  await page.mouse.up();

  // A formula sets Left of "bound": 3 px from the edge of "box", it gets no line.
  await press(page, 300, 80);
  await moveTo(page, 223, 277);
  await expect(position(page)).toHaveText('Left fixed, Top 240');
  await expect.poll(() => shown(page)).toEqual(['y 240']);
  await page.mouse.up();
});

test('a copy dragged with Alt snaps to the original', async ({ page }) => {
  await open(page, moving);
  await page.keyboard.down('Alt');
  await press(page, 100, 80);
  await moveTo(page, 223, 82);
  await expect(position(page)).toHaveText('Left 160, Top 40');
  await expect.poll(() => shown(page)).toContain('x 160');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
  expect(await boxOf(page, 'box 2')).toEqual([160, 40, 120, 80]);
});

test('a resize snaps the dragged side to another item', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  const handle = page.locator('[data-testid="resize-handle"][data-handle="e"]');
  await expect(handle).toBeVisible();
  await handle.hover();
  await page.mouse.down();
  await moveTo(page, 237, 80);
  await expect(position(page)).toHaveText('Width 200, Height 80');
  await expect.poll(() => shown(page)).toEqual(['x 240']);
  await page.keyboard.down('Control');
  await expect(position(page)).toHaveText('Width 197, Height 80');
  await expect(lines(page)).toHaveCount(0);
  await page.keyboard.up('Control');
  await expect(position(page)).toHaveText('Width 200, Height 80');
  await page.mouse.up();
  await expect(lines(page)).toHaveCount(0);
  expect(await boxOf(page, 'box')).toEqual([40, 40, 200, 80]);
  await keys(page, 'Control+z');
  expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
});

test('the distance is the same number of screen pixels at every zoom', async ({ page }) => {
  await open(page, moving);
  await click(page, 100, 80);
  const level = status(page).getByLabel('Zoom level');
  const fitted = await level.textContent();

  for (const wheel of [40, -40]) {
    await status(page).getByRole('button', { name: 'Fit' }).click();
    await expect(level).toHaveText(fitted ?? '');
    await page.mouse.move(...(await at(page, 160, 80)));
    await page.keyboard.down('Control');
    for (let i = 0; i < 6; i++) {
      // Each step shows before the next: the scale read below must be the last one's.
      const before = await level.textContent();
      await page.mouse.wheel(0, wheel);
      await expect(level).not.toHaveText(before ?? '');
    }
    await page.keyboard.up('Control');
    const scale = Number((await level.textContent())?.replace('%', '')) / 100;
    if (wheel > 0) expect(scale).toBeLessThan(0.3);
    else expect(scale).toBeGreaterThan(2.5);
    const area = await page.getByTestId('selection-layer').boundingBox();
    const [[left, top] = [NaN, NaN], , [right, bottom] = [NaN, NaN]] = await corners(page);
    if (area === null) throw new Error('Not laid out');
    const from = [area.x + right - (right - left) / 6, area.y + (top + bottom) / 2] as const;
    // The right edge has 80 px to go to "bound".
    for (const [short, snaps] of [
      [8, false],
      [5, true],
    ] as const) {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(from[0] + 80 * scale - short, from[1], { steps: 5 });
      await expect(position(page)).toHaveText(/^Left \d+, Top 40$/);
      if (snaps) await expect(position(page)).toHaveText('Left 120, Top 40');
      else await expect(position(page)).not.toHaveText('Left 120, Top 40');
      await keys(page, 'Escape');
      await page.mouse.up();
    }
  }
});

test('the Snap switch works by keyboard and is remembered', async ({ page }) => {
  await open(page, moving);
  await expect(snapSwitch(page)).toBeChecked();
  await snapSwitch(page).focus();
  await keys(page, 'Space');
  await expect(snapSwitch(page)).not.toBeChecked();

  await press(page, 100, 80);
  await moveTo(page, 183, 277);
  await expect(position(page)).toHaveText('Left 123, Top 237');
  await expect(lines(page)).toHaveCount(0);
  await page.mouse.up();

  await page.reload();
  await expect(snapSwitch(page)).not.toBeChecked();
  // By its label too; the hidden input lies over it and takes the click for it.
  await status(page).getByText('Snap', { exact: true }).click({ force: true });
  await expect(snapSwitch(page)).toBeChecked();
});

test.describe('on a Mac', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  });

  test('a press with Ctrl, a right-click there, drags neither item nor handle', async ({
    page,
  }) => {
    await open(page, moving);
    await click(page, 100, 80);
    const handle = page.locator('[data-testid="resize-handle"][data-handle="e"]');
    await expect(handle).toBeVisible();
    await page.keyboard.down('Control');
    await press(page, 100, 80);
    await moveTo(page, 140, 80);
    await expect(position(page)).toHaveCount(0);
    await page.mouse.up();
    await handle.hover();
    await page.mouse.down();
    await moveTo(page, 240, 80);
    await expect(position(page)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Control');
    expect(await boxOf(page, 'box')).toEqual([40, 40, 120, 80]);
  });
});
