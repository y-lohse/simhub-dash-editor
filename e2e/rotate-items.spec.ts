import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  corners,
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
import { toggle, treeItem } from './editor';

const rotating = fileURLToPath(new URL('./fixtures/Rotating', import.meta.url));

expectNoConsoleErrors();

const zones = (page: Page) => page.getByTestId('rotate-zone');
const zone = (page: Page, corner: string) =>
  page.locator(`[data-testid="rotate-zone"][data-corner="${corner}"]`);
const angle = (page: Page) => page.getByTestId('rotate-angle');

type Point = [number, number];

async function middle(page: Page, of: ReturnType<typeof zone>): Promise<Point> {
  await frame(page);
  await frame(page);
  const box = await of.boundingBox();
  if (box === null) throw new Error('Not there');
  return [box.x + box.width / 2, box.y + box.height / 2];
}

function around([x, y]: Point, [cx, cy]: Point, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
}

/** Presses the zone at `corner` and takes it `degrees` around the selected item, held down. */
async function turn(page: Page, corner: string, degrees: number) {
  const from = await middle(page, zone(page, corner));
  const centre = await middle(page, selected(page));
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...around(from, centre, degrees), { steps: 8 });
  return { from, centre };
}

const written = async (page: Page, name: string) =>
  itemIn(await exported(page, 'Rotating.djson'), name);
const rotationOf = async (page: Page, name: string) => (await written(page, name))['Rotation'];

test('a drag outside a corner turns the item, as one undo step', async ({ page }) => {
  await open(page, rotating);
  await click(page, 160, 140);
  await expect(zones(page)).toHaveCount(4);
  await expect(zone(page, 'se')).toHaveCSS('cursor', /^url\("data:image\/svg/);
  await turn(page, 'se', 30);
  await expect(angle(page)).toHaveText('30°');
  await expect(page.getByTestId('snap-line')).toHaveCount(0);
  await page.mouse.up();
  await expect(angle(page)).toHaveCount(0);
  const item = await written(page, 'box');
  expect([item['Left'], item['Top'], item['Width'], item['Height'], item['Rotation']]).toEqual([
    100, 100, 120, 80, 30,
  ]);
  await keys(page, 'Control+z');
  expect(await written(page, 'box')).not.toHaveProperty('Rotation');
  await keys(page, 'Control+Shift+Z');
  expect(await rotationOf(page, 'box')).toBe(30);
});

test('Shift steps by 15 at once, keys wait, Esc and a lost pointer end it', async ({ page }) => {
  await open(page, rotating);
  await click(page, 160, 140);
  await turn(page, 'ne', 40);
  await expect(angle(page)).toHaveText('40°');
  await page.keyboard.down('Shift');
  await expect(angle(page)).toHaveText('45°');
  await page.keyboard.up('Shift');
  await expect(angle(page)).toHaveText('40°');
  await keys(page, 'Delete', 's', 'Control+z');
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  await expect(angle(page)).toHaveText('40°');
  await keys(page, 'Escape');
  await expect(angle(page)).toHaveCount(0);
  await page.mouse.up();
  expect(await written(page, 'box')).not.toHaveProperty('Rotation');

  await turn(page, 'ne', 40);
  await expect(angle(page)).toHaveText('40°');
  // The mouse is pointer 1.
  await page.evaluate(
    `document.querySelector('[data-testid="rotate-zone"]').parentElement.releasePointerCapture(1)`,
  );
  await page.mouse.move(5, 5);
  await expect(angle(page)).toHaveCount(0);
  await page.mouse.up();
  // What it did stays, as one step.
  expect(await rotationOf(page, 'box')).toBe(40);
  await keys(page, 'Control+z');
  expect(await written(page, 'box')).not.toHaveProperty('Rotation');
});

test('a value from the file stays until the item is turned', async ({ page }) => {
  // Several exports.
  test.slow();
  await open(page, rotating);
  // A step to undo, to see that none is added after it.
  await click(page, 160, 140);
  await turn(page, 'se', 30);
  await page.mouse.up();
  await click(page, 410, 110);
  const { from, centre } = await turn(page, 'nw', 30);
  await expect(angle(page)).toHaveText('30°');
  await page.mouse.move(...from, { steps: 5 });
  await expect(angle(page)).toHaveText('720°');
  await page.mouse.up();
  await zone(page, 'nw').click();
  expect(await rotationOf(page, 'spun')).toBe(720);
  await keys(page, 'Control+z');
  expect(await written(page, 'box')).not.toHaveProperty('Rotation');

  // Round more than once, pointer position by position.
  await click(page, 410, 110);
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let degrees = 45; degrees <= 540; degrees += 45) {
    await page.mouse.move(...around(from, centre, degrees));
  }
  await expect(angle(page)).toHaveText('180°');
  await page.mouse.move(...around(from, centre, 560));
  await expect(angle(page)).toHaveText('-160°');
  await page.mouse.up();
  expect(await rotationOf(page, 'spun')).toBe(-160);
});

test('a click in a zone is one on what lies there, and a handle wins', async ({ page }) => {
  await open(page, rotating);
  await click(page, 160, 140);
  const [x, y] = await middle(page, zone(page, 'ne'));
  const corner = page.locator('[data-testid="resize-handle"][data-handle="ne"]');
  const at = await middle(page, corner);
  const hit = await page.evaluate(
    `document.elementFromPoint(${String(at[0])}, ${String(at[1])})?.getAttribute('data-testid')`,
  );
  expect(hit).toBe('resize-handle');
  // "neighbour" is under this zone.
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await expect(selected(page)).toHaveAttribute('data-path', '1');
  await keys(page, 'Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await click(page, 160, 140);
  await expect(selected(page)).toHaveAttribute('data-path', '0');
  await page.mouse.click(x, y);
  await expect(selected(page)).toHaveAttribute('data-path', '1');
  // A click on nothing deselects, as it did.
  await click(page, 160, 140);
  await zone(page, 'nw').click();
  await expect(selected(page)).toHaveCount(0);

  // Alt + drag on the item near its corner still copies.
  await click(page, 160, 140);
  await page.keyboard.down('Alt');
  // Clear of the handle there.
  await press(page, 118, 164);
  await moveTo(page, 118, 204);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveCount(2);
});

test('a layer, several items and a Rotation formula in live mode offer none', async ({ page }) => {
  await open(page, rotating);
  await treeItem(page, 'Layer', 'rows').click({ position: { x: 60, y: 8 } });
  await expect(selected(page)).toHaveCount(1);
  await expect(zones(page)).toHaveCount(0);
  await click(page, 160, 140);
  await expect(zones(page)).toHaveCount(4);
  await page.keyboard.down('Shift');
  await click(page, 410, 110);
  await page.keyboard.up('Shift');
  await expect(selected(page)).toHaveCount(2);
  await expect(zones(page)).toHaveCount(0);
  await click(page, 160, 140);
  await page.getByRole('button', { name: 'Lock box', exact: true }).click();
  await expect(zones(page)).toHaveCount(0);

  await click(page, 610, 110);
  await expect(selected(page)).toHaveCount(1);
  await expect(zones(page)).toHaveCount(0);
  await expect(page.getByTestId('position-marker')).toHaveAccessibleName(
    'A formula sets Rotation, so turning cannot change it.',
  );
  await keys(page, 's');
  await expect(zones(page)).toHaveCount(4);
  await turn(page, 'se', 25);
  await expect(angle(page)).toHaveText('25°');
  await page.mouse.up();
  const item = await written(page, 'bound');
  expect(item['Rotation']).toBe(25);
  expect(item['Bindings']).toEqual({
    Rotation: { Formula: { Expression: '10' }, Mode: 2 },
  });
});

test('in turned groups the item follows the pointer and keeps its own angle', async ({ page }) => {
  test.slow();
  await open(page, rotating);
  await treeItem(page, 'GroupItem', 'turned').click();
  await toggle(treeItem(page, 'GroupItem', 'turned'));
  await treeItem(page, 'RectangleItem', 'needle').click();

  async function follows(degrees: number, shown: string) {
    const before = await corners(page);
    const centre: Point = [
      before.reduce((sum, [x]) => sum + x, 0) / 4,
      before.reduce((sum, [, y]) => sum + y, 0) / 4,
    ];
    await turn(page, 'se', degrees);
    await expect(angle(page)).toHaveText(shown);
    await expect
      .poll(async () => {
        const after = await corners(page);
        return Math.max(
          ...before.map((corner, i) => {
            const [x, y] = around(corner, centre, degrees);
            const [isX = NaN, isY = NaN] = after[i] ?? [];
            return Math.hypot(isX - x, isY - y);
          }),
        );
      })
      .toBeLessThan(1.5);
    await page.mouse.up();
  }

  await follows(40, '60°');
  expect(await rotationOf(page, 'needle')).toBe(60);
  expect(await rotationOf(page, 'turned')).toBe(30);

  await toggle(treeItem(page, 'GroupItem', 'inner'));
  await treeItem(page, 'RectangleItem', 'dot').click();
  await follows(-35, '-35°');
  expect(await rotationOf(page, 'dot')).toBe(-35);
  expect(await rotationOf(page, 'inner')).toBe(45);
});

test('the angle stays in the window, and a tiny zoom keeps the zones', async ({ page }) => {
  await open(page, rotating);
  await click(page, 160, 140);
  const side = async () => {
    await frame(page);
    await frame(page);
    return (await zone(page, 'ne').boundingBox())?.width;
  };
  expect(await side()).toBeCloseTo(20, 0);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  expect(await side()).toBeCloseTo(20, 0);
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('No viewport');
  const from = await middle(page, zone(page, 'ne'));
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(viewport.width - 1, viewport.height - 1, { steps: 5 });
  await expect(angle(page)).toBeVisible();
  const box = await angle(page).boundingBox();
  if (box === null) throw new Error('No angle');
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  await keys(page, 'Escape');
  await page.mouse.up();
});

test.describe('on a Mac', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });

  test('a press with Ctrl turns nothing', async ({ page }) => {
    await open(page, rotating);
    await click(page, 160, 140);
    await page.keyboard.down('Control');
    await turn(page, 'se', 40);
    await expect(angle(page)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Control');
    expect(await written(page, 'box')).not.toHaveProperty('Rotation');
  });
});
