import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTestValues } from './editor';

const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);
const switching = fileURLToPath(new URL('./fixtures/ScreenSwitching', import.meta.url));

test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const area = (page: Page) => page.getByRole('region', { name: 'Canvas' });
const level = (page: Page) => page.getByLabel('Zoom level');
const button = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name, exact: true });
const preview = (page: Page) => page.getByRole('button', { name: 'Preview' });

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

test('a Safari pinch zooms around the pointer, without zooming the page', async ({ page }) => {
  await open(page);
  // Small enough for the canvas to be the whole screen.
  await button(page, 'Zoom to 100%').click();
  await button(page, 'Zoom out').click();
  await expect(level(page)).toHaveText('67%');
  const before = await drawn(page);
  const x = before.x + before.width * 0.4;
  const y = before.y + before.height * 0.6;
  // Chromium has no gesture events: these are Safari's, two pinches that halve the zoom.
  const kept = await page.evaluate<boolean[]>(`
    [['gesturestart', 1], ['gesturechange', 0.9], ['gesturechange', 0.8], ['gestureend', 0.8],
     ['gesturestart', 1], ['gesturechange', 0.625], ['gestureend', 0.625]].map(([type, scale]) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { scale, clientX: ${String(x)}, clientY: ${String(y)} });
      return !document.querySelector('canvas[aria-label="Screen preview"]').dispatchEvent(event);
    })
  `);
  expect(kept).toEqual(Array(7).fill(true));
  await expect(level(page)).toHaveText('33%');
  const after = await drawn(page);
  expect(after.x + after.width * 0.4).toBeCloseTo(x, 0);
  expect(after.y + after.height * 0.6).toBeCloseTo(y, 0);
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

test('the status line buttons and the keys zoom; a text field keeps the keys', async ({ page }) => {
  await open(page);
  const fitted = await level(page).innerText();
  await button(page, 'Zoom to 100%').click();
  await expect(level(page)).toHaveText('100%');
  await button(page, 'Zoom in').click();
  await expect(level(page)).toHaveText('150%');
  await button(page, 'Zoom out').click();
  await expect(level(page)).toHaveText('100%');
  await button(page, 'Fit').click();
  await expect(level(page)).toHaveText(fitted);

  await prevented(page);
  for (const [keys, shown] of [
    ['Control+0', '100%'],
    ['Control+Equal', '150%'],
    ['Control+Shift+Equal', '225%'],
    ['Meta+Minus', '150%'],
    ['Meta+0', '100%'],
  ] as const) {
    await page.keyboard.press(keys);
    await expect(level(page)).toHaveText(shown);
    // The modifiers' own events come first.
    expect((await prevented(page)).at(-1)).toBe(true);
  }
  // On a French keyboard Shift + 1 types "1" and the key alone "&".
  await page.evaluate(
    `window.dispatchEvent(new KeyboardEvent('keydown', { key: '&', code: 'Digit1', shiftKey: true }))`,
  );
  await expect(level(page)).toHaveText(fitted);

  await button(page, 'Zoom to 100%').click();
  await button(page, 'Zoom in').click();
  await openTestValues(page);
  await page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' }).focus();
  await prevented(page);
  await page.keyboard.press('Control+0');
  // Only the page's zoom is still kept from the browser.
  expect(await prevented(page)).toEqual([false, true]);
  await page.keyboard.press('Shift+Digit1');
  await page.keyboard.press('Space');
  expect(await prevented(page)).toEqual([false, false, false]);
  await expect(level(page)).toHaveText('150%');
});

test('Space presses a focused button, unless it is used to drag', async ({ page }) => {
  await open(page);
  await button(page, 'Zoom to 100%').click();
  await button(page, 'Zoom out').focus();
  await page.keyboard.press('Space');
  await expect(level(page)).toHaveText('67%');

  const before = await drawn(page);
  await page.mouse.move(before.x + 100, before.y + 100);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(before.x + 140, before.y + 100);
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(async () => (await boxOf(canvas(page))).x).toBeCloseTo(before.x + 40, 0);
  await expect(level(page)).toHaveText('67%');
});

test('resizing keeps the zoom; Preview fits and gives the view back', async ({ page }) => {
  await open(page);
  await button(page, 'Zoom to 100%').click();
  await button(page, 'Zoom out').click();
  await page.mouse.move(700, 450);
  await page.mouse.wheel(40, 30);
  await expect(level(page)).toHaveText('67%');
  const zoomed = await drawn(page);

  await page.getByRole('button', { name: 'Collapse screens and items' }).click();
  await expect.poll(async () => (await boxOf(canvas(page))).x).not.toBe(zoomed.x);
  await expect(level(page)).toHaveText('67%');
  await page.getByRole('button', { name: 'Expand screens and items' }).click();
  await expect.poll(async () => drawn(page)).toEqual(zoomed);

  await preview(page).click();
  const room = () => boxOf(area(page));
  await expect
    .poll(async () => {
      const box = await drawn(page);
      const { width, height } = await room();
      return Math.round(Math.min(width - box.width, height - box.height));
    })
    .toBe(32);
  const shown = await drawn(page);
  await page.mouse.move(700, 450);
  await page.mouse.wheel(40, 30);
  await zoomWheel(page, 700, 450, -100);
  await page.keyboard.press('Control+0');
  expect(await drawn(page)).toEqual(shown);

  await preview(page).click();
  await expect.poll(async () => drawn(page)).toEqual(zoomed);
  await expect(level(page)).toHaveText('67%');
});

test('another shown screen fits; live frames do not move the view', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(switching);
  await expect(level(page)).toHaveText(/%$/);
  const fitted = await level(page).innerText();
  await button(page, 'Zoom to 100%').click();
  // The dashboard is computed at 60 Hz meanwhile.
  await page.waitForTimeout(500);
  await expect(level(page)).toHaveText('100%');

  // With Auto on, the game state changes the shown screen by itself.
  await page.getByRole('group', { name: 'Game state' }).getByText('In pits').click();
  await expect(level(page)).toHaveText(fitted);
  await button(page, 'Zoom to 100%').click();
  await page.getByRole('button', { name: 'Garage', exact: true }).click();
  await expect(level(page)).toHaveText(fitted);

  await button(page, 'Zoom to 100%').click();
  await page.getByLabel('Open a dashboard folder').setInputFiles(switching);
  await expect(level(page)).toHaveText(fitted);
});
