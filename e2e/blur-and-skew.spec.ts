import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  corners,
  drag,
  expectNoConsoleErrors,
  exported,
  frame,
  itemIn,
  keys,
  open,
  selected,
} from './canvas';
import { openProblems, openTestValues, status, treeItem } from './editor';

// 800 × 480, red on black: "box" (100, 100, 120 × 100), "glow" (400, 100), its blur a tenth of the
// speed, and "slanted" (200, 300) by 45° sideways, with a negative blur.
const effects = fileURLToPath(new URL('./fixtures/Effects', import.meta.url));
// As the export writes it: without line breaks.
const original = JSON.stringify(JSON.parse(readFileSync(`${effects}/Effects.djson`, 'utf8')));

expectNoConsoleErrors();

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const section = (page: Page) => panel(page).getByRole('button', { name: /^Effects/ });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
const written = async (page: Page, name: string) =>
  itemIn(await exported(page, 'Effects.djson'), name);

/** The red of the screen preview at a dashboard point. */
const red = (page: Page, x: number, y: number) =>
  page.evaluate<number>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    const scale = canvas.width / 800;
    return canvas.getContext('2d')
      .getImageData(Math.round(${String(x)} * scale), Math.round(${String(y)} * scale), 1, 1).data[0];
  })()`);
const expectRed = (page: Page, x: number, y: number, least: number, most: number) =>
  expect
    .poll(async () => {
      const value = await red(page, x, y);
      return value >= least && value <= most;
    })
    .toBe(true);

async function openEffects(page: Page) {
  await open(page, effects);
  await expectRed(page, 160, 150, 255, 255);
}

test('blur and skew are edited in the panel, undone and exported', async ({ page }) => {
  // Several exports.
  test.slow();
  await openEffects(page);
  expect(await exported(page, 'Effects.djson')).toBe(original);

  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(section(page)).toHaveAttribute('aria-expanded', 'false');
  await section(page).click();
  await expect(field(page, 'Blur')).toHaveValue('0');
  await enter(page, 'Blur', '30');
  // 10 px outside, one standard deviation: 16 % of 255.
  await expectRed(page, 230, 150, 25, 60);
  await enter(page, 'Skew sideways (°)', '45');
  await enter(page, 'Skew up/down (°)', '-10');
  // The slanted item leaves its old upper right corner.
  await expectRed(page, 212, 108, 0, 60);
  expect(await written(page, 'box')).toEqual({
    ...itemIn(original, 'box'),
    BlurRadius: 30,
    SkewAngleX: 45,
    SkewAngleY: -10,
  });

  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z', 'Control+z', 'Control+z');
  await expectRed(page, 212, 108, 255, 255);
  await expectRed(page, 230, 150, 0, 0);
  expect(await exported(page, 'Effects.djson')).toBe(original);
});

test('a blur with a formula follows the test values and is no problem', async ({ page }) => {
  await openEffects(page);
  await expectRed(page, 530, 150, 0, 0);
  await openTestValues(page);
  await page
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .fill('300');
  await expectRed(page, 530, 150, 25, 60);
  await openProblems(page);
  await expect(
    page.getByRole('region', { name: 'Formula problems' }).getByRole('heading'),
  ).toHaveText('Formula problems (0)');
});

test('a slanted item is clicked, moved and resized by its shape', async ({ page }) => {
  await openEffects(page);
  // In its box, but beside what is drawn: the top is 50 to the left.
  await click(page, 310, 310);
  await expect(selected(page)).toHaveCount(0);
  await click(page, 165, 310);
  await expect(selected(page)).toHaveCount(1);
  const zoom = Number(
    (await status(page).getByLabel('Zoom level').textContent())?.replace('%', ''),
  );
  const [a, , , d] = await corners(page);
  if (a === undefined || d === undefined) throw new Error('No outline');
  expect(((d[0] - a[0]) / zoom) * 100).toBeCloseTo(100, 0);
  expect(((d[1] - a[1]) / zoom) * 100).toBeCloseTo(100, 0);

  await drag(page, [260, 350], [290, 340]);
  await expect.poll(async () => (await written(page, 'slanted'))['Left']).toBe(230);
  expect(await written(page, 'slanted')).toMatchObject({ Top: 290, Width: 120, Height: 100 });

  // The lower right handle, along the slant: only the height grows, and the top stays.
  await frame(page);
  await frame(page);
  const before = await corners(page);
  const handle = page.locator('[data-testid="resize-handle"][data-handle="se"]');
  const box = await handle.boundingBox();
  if (box === null) throw new Error('No handle');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const by = (20 * zoom) / 100;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Without snapping.
  await page.keyboard.down('Control');
  await page.mouse.move(x + by, y + by, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Control');
  const after = await corners(page);
  expect(await written(page, 'slanted')).toMatchObject({ Width: 120, Height: 120, SkewAngleX: 45 });
  for (const i of [0, 1]) {
    expect(after[i]?.[0]).toBeCloseTo(before[i]?.[0] ?? NaN, 0);
    expect(after[i]?.[1]).toBeCloseTo(before[i]?.[1] ?? NaN, 0);
  }
});

test('an item in a slanted group turns with the pointer', async ({ page }) => {
  await openEffects(page);
  await page.keyboard.down('Control');
  await click(page, 640, 340);
  await page.keyboard.up('Control');
  await expect(selected(page)).toHaveCount(1);
  await frame(page);
  await frame(page);
  const middle = async (of: ReturnType<typeof selected>): Promise<[number, number]> => {
    const box = await of.boundingBox();
    if (box === null) throw new Error('Not there');
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const [cx, cy] = await middle(selected(page));
  const from = await middle(page.locator('[data-testid="rotate-zone"][data-corner="se"]'));
  // Turned by 30° in the group, whose slant takes x, y to x + y, y.
  const y = from[1] - cy;
  const x = from[0] - cx - y;
  const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  const down = x * sin + y * cos;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(cx + x * cos - y * sin + down, cy + down, { steps: 8 });
  await expect(page.getByTestId('rotate-angle')).toHaveText('30°');
  await page.mouse.up();
  await expect(field(page, 'Rotation')).toHaveValue('30');
});
