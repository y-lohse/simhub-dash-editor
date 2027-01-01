import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  expectNoConsoleErrors,
  exported,
  frame,
  itemIn,
  keys,
  open,
  selected,
} from './canvas';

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
}

const written = async (page: Page, name: string) =>
  itemIn(await exported(page, 'Rotating.djson'), name);

test('turn an item in static mode and undo without changing its formula', async ({ page }) => {
  await open(page, rotating);
  await click(page, 610, 110);
  await expect(zones(page)).toHaveCount(0);
  await keys(page, 's');
  await expect(zones(page)).toHaveCount(4);
  const original = {
    Left: 560,
    Top: 80,
    Width: 100,
    Height: 60,
    Bindings: { Rotation: { Formula: { Expression: '10' }, Mode: 2 } },
  };

  await turn(page, 'se', 25);
  await expect(angle(page)).toHaveText('25°');
  await keys(page, 'Delete', 'Escape');
  await page.mouse.up();
  await expect(angle(page)).toHaveCount(0);
  expect(await written(page, 'bound')).not.toHaveProperty('Rotation');

  await turn(page, 'se', 25);
  await expect(angle(page)).toHaveText('25°');
  // The mouse is pointer 1.
  await page.evaluate(
    `document.querySelector('[data-testid="rotate-zone"]').parentElement.releasePointerCapture(1)`,
  );
  await page.mouse.move(5, 5);
  await expect(angle(page)).toHaveCount(0);
  await page.mouse.up();
  expect(await written(page, 'bound')).toMatchObject({ ...original, Rotation: 25 });
  await keys(page, 'Control+z');
  const restored = await written(page, 'bound');
  expect(restored).toMatchObject(original);
  expect(restored).not.toHaveProperty('Rotation');
});
