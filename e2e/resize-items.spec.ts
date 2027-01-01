import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { click, expectNoConsoleErrors, exported, frame, itemIn, keys, open } from './canvas';
import { status } from './editor';

const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));

expectNoConsoleErrors();

const handle = (page: Page, name: string) =>
  page.locator(`[data-testid="resize-handle"][data-handle="${name}"]`);
const size = (page: Page) => page.getByTestId('move-position');

async function centreOf(page: Page, name: string): Promise<[number, number]> {
  await frame(page);
  await frame(page);
  const box = await handle(page, name).boundingBox();
  if (box === null) throw new Error(`No handle ${name}`);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

/** Presses the handle `name` and moves it `dx`, `dy` CSS pixels, without releasing. */
async function pull(page: Page, name: string, dx: number, dy: number) {
  const [x, y] = await centreOf(page, name);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
}

async function zoomOf(page: Page): Promise<number> {
  const zoom = await status(page).getByLabel('Zoom level').textContent();
  return Number(zoom?.replace('%', '')) / 100;
}

test('resize a bound edge in static mode without losing a field edit or its formula', async ({
  page,
}) => {
  await open(page, moving);
  await click(page, 300, 80);
  await expect(handle(page, 'w')).toHaveCount(0);
  await keys(page, 's');
  await expect(handle(page, 'w')).toBeVisible();
  const scale = await zoomOf(page);
  await page.getByLabel('Inspected item').getByRole('textbox', { name: 'Height' }).fill('100');

  // The left edge starts at 200 in static mode and snaps to the box at 160.
  await pull(page, 'w', -37 * scale, 0);
  await expect(size(page)).toHaveText(/^Width 160, Height /);
  await keys(page, 'Delete');
  await page.mouse.up();
  await expect(size(page)).toHaveCount(0);
  const edited = {
    Left: 200,
    Top: 40,
    Width: 120,
    Height: 100,
    Bindings: { Left: { Formula: { Expression: '240' }, Mode: 2 } },
  };
  const written = async () => itemIn(await exported(page, 'Moving.djson'), 'bound');
  expect(await written()).toMatchObject({ ...edited, Left: 160, Width: 160 });
  await keys(page, 'Control+z');
  expect(await written()).toMatchObject(edited);
});
