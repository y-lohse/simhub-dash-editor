import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);
test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const area = (page: Page) => page.getByRole('region', { name: 'Canvas' });
const level = (page: Page) => page.getByLabel('Zoom level');
async function boxOf(target: ReturnType<typeof canvas>) {
  const box = await target.boundingBox();
  if (box === null) throw new Error('Not laid out');
  return box;
}

/** The canvas's box, once the draw that follows a change has happened. */
async function drawn(page: Page) {
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');
  return boxOf(canvas(page));
}

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
  await expect(level(page)).toHaveText(/%$/);
  await expect.poll(async () => (await boxOf(canvas(page))).width).toBeGreaterThan(400);
  // The page records whether the browser's own reaction to each wheel and key was prevented.
  await page.evaluate(`
    window.prevented = [];
    for (const type of ['wheel', 'keydown']) {
      window.addEventListener(type, (event) => window.prevented.push(event.defaultPrevented));
    }
  `);
}

const prevented = (page: Page) => page.evaluate<boolean[]>('window.prevented.splice(0)');

/** Ctrl + wheel with the pointer at (x, y) of the page. */
async function zoomWheel(page: Page, x: number, y: number, deltaY: number) {
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
}

test('zooms around the pointer, pans and fits, without zooming the page', async ({ page }) => {
  await open(page);
  const fitted = await drawn(page);
  const fittedLevel = await level(page).innerText();
  const x = fitted.x + fitted.width * 0.3;
  const y = fitted.y + fitted.height * 0.7;

  // Zoomed out, the canvas is still the whole screen.
  await prevented(page);
  await zoomWheel(page, x, y, 100);
  await zoomWheel(page, x, y, 100);
  await expect(level(page)).not.toHaveText(fittedLevel);
  const out = await drawn(page);
  expect(out.width).toBeLessThan(fitted.width * 0.7);
  expect((x - out.x) / out.width).toBeCloseTo(0.3, 2);
  expect((y - out.y) / out.height).toBeCloseTo(0.7, 2);
  // Control itself and each wheel; only the wheels have a browser reaction to prevent.
  expect((await prevented(page)).filter(Boolean)).toHaveLength(2);

  // The deltas the page gets, which Playwright scales by the device pixel ratio.
  await page.mouse.wheel(60, -40);
  await expect.poll(async () => (await boxOf(canvas(page))).x).toBeCloseTo(out.x - 30, 0);
  expect((await drawn(page)).y).toBeCloseTo(out.y + 20, 0);
  expect(await prevented(page)).toEqual([true]);

  const start = await drawn(page);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 40, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(async () => (await boxOf(canvas(page))).x).toBeCloseTo(start.x + 50, 0);
  expect((await drawn(page)).y).toBeCloseTo(start.y + 40, 0);

  await page.keyboard.press('Shift+Digit1');
  await expect(level(page)).toHaveText(fittedLevel);
  expect(await drawn(page)).toEqual(fitted);
  expect(await page.evaluate('[devicePixelRatio, visualViewport.scale]')).toEqual([2, 1]);
});

test('at 1600 % draws only what the canvas area shows, and keeps some in view', async ({
  page,
}) => {
  await open(page);
  const room = await boxOf(area(page));
  const middle = [room.x + room.width / 2, room.y + room.height / 2] as const;
  for (let i = 0; i < 20; i++) await zoomWheel(page, ...middle, -100);
  await expect(level(page)).toHaveText('1600%');
  await expect.poll(async () => (await boxOf(canvas(page))).width).toBeCloseTo(room.width, 0);
  await expect(canvas(page)).toHaveAttribute('width', String(Math.round(room.width * 2)));
  await expect(canvas(page)).toHaveAttribute('height', String(Math.round(room.height * 2)));

  await page.mouse.wheel(1e6, 1e6);
  await expect.poll(async () => (await boxOf(canvas(page))).width).toBeCloseTo(32, 0);
  expect((await drawn(page)).height).toBeCloseTo(32, 0);
});
