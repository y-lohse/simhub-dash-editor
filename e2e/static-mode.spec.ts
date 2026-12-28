import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openTestValues, toggle, treeItem } from './editor';

// Two screens the speed switches between, "Slow" (under 100) and "Fast". "Slow" has "count", which
// shows a variable counting the frames; "blinker", which blinks; a repeated layer "rows"; and
// names the layer screens "Below" and "Above". "Popup" is an overlay that is always on. Every text
// writes "written …" and has a formula that shows something else.
const dashboard = fileURLToPath(new URL('./fixtures/Static', import.meta.url));

// Strings, not functions: e2e/ compiles without the DOM types. Records the last draw of the screen
// canvas.
const instrument = `
  window.drawn = [];
  window.screenDraws = 0;
  const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
    get() { return width.get.call(this); },
    set(value) {
      if (this.getAttribute('aria-label') === 'Screen preview') {
        window.drawn = [];
        window.screenDraws++;
      }
      width.set.call(this, value);
    },
  });
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
    window.drawn.push(text);
    return fillText.call(this, text, ...args);
  };
`;

const drawnText = async (page: Page) => (await page.evaluate<string[]>('window.drawn')).join(' | ');
const draws = (page: Page) => page.evaluate<number>('window.screenDraws');

const mode = (page: Page) => page.getByRole('radiogroup', { name: 'Canvas mode' });
const modeRadio = (page: Page, name: 'Live' | 'Static') => mode(page).getByRole('radio', { name });
const chooseMode = (page: Page, name: 'Live' | 'Static') =>
  mode(page).getByText(name, { exact: true }).click();
const screen = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name, exact: true });
const idle = (page: Page) => page.getByRole('radio', { name: 'Idle' });
const speed = (page: Page) =>
  page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
// A formula with no row of its own, so its result also shows in static mode.
const result = (page: Page) => page.getByRole('group', { name: 'TextMask', exact: true });
const frames = async (page: Page) =>
  Number(/frames (\d+)/.exec(await result(page).getByLabel('Result').innerText())?.[1]);
const preview = (page: Page) => page.getByRole('button', { name: 'Preview' });

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(dashboard);
  await expect.poll(() => drawnText(page)).toContain('live popup');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('static mode draws what the file writes while the live loop goes on', async ({ page }) => {
  await treeItem(page, 'TextItem', 'count').click();
  await expect.poll(() => frames(page)).toBeGreaterThan(30);

  await chooseMode(page, 'Static');
  await expect.poll(() => drawnText(page)).toContain('written count');
  // The layer's original and its one copy, and the named layer screens; no overlay.
  expect((await drawnText(page)).split(' | ')).toEqual([
    'written below',
    'written count',
    'written row',
    'written row',
    'written above',
  ]);
  const still = await draws(page);
  const counted = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(counted + 60);
  // Neither the blinking box nor the counter draws anything.
  expect(await draws(page)).toBe(still);

  // An edit draws again.
  await screen(page, 'Slow').press('F2');
  await page.keyboard.type('Stint');
  await page.keyboard.press('Enter');
  await expect.poll(() => draws(page)).toBeGreaterThan(still);
  await expect(screen(page, 'Stint')).toHaveAttribute('aria-pressed', 'true');

  // So does undoing it.
  const edited = await draws(page);
  await page.keyboard.press('Control+z');
  await expect(screen(page, 'Slow')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => draws(page)).toBeGreaterThan(edited);
  expect(await drawnText(page)).toContain('written count');

  const beforeLive = await frames(page);
  await chooseMode(page, 'Live');
  await expect.poll(() => drawnText(page)).toMatch(/frames \d+.*live popup/);
  expect(await frames(page)).toBeGreaterThanOrEqual(beforeLive);
});

test('Preview from static mode shows the live dashboard and returns to static', async ({
  page,
}) => {
  await treeItem(page, 'TextItem', 'count').click();
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  await chooseMode(page, 'Static');
  await expect.poll(() => drawnText(page)).toContain('written count');

  await preview(page).click();
  await expect.poll(() => drawnText(page)).toMatch(/frames \d+/);
  await expect(modeRadio(page, 'Static')).toBeDisabled();
  await expect(idle(page)).toBeEnabled();
  await page.keyboard.press('s');
  await expect(modeRadio(page, 'Static')).toBeChecked();

  await page.keyboard.press('Escape');
  await expect.poll(() => drawnText(page)).toContain('written count');
  await expect(modeRadio(page, 'Static')).toBeChecked();
  await expect(page.getByLabel('Zoom level')).toHaveText('100%');
  await expect(treeItem(page, 'TextItem', 'count')).toHaveAttribute('aria-selected', 'true');
});

test('the shown screen stays in static mode, and live follows the game', async ({ page }) => {
  await openTestValues(page);
  await chooseMode(page, 'Static');
  await expect(idle(page)).toBeDisabled();
  await page.getByRole('group', { name: 'Game state' }).hover();
  await expect(page.getByRole('tooltip', { name: 'Static mode keeps this screen' })).toBeVisible();

  await speed(page).fill('200');
  // The game moves on; the canvas and the list's selection do not, also once the field is left.
  await speed(page).blur();
  await expect(screen(page, 'Slow')).toHaveAttribute('aria-pressed', 'true');
  expect(await drawnText(page)).toContain('written count');

  // The panel's results go on for the screen static mode holds, not for the game's.
  await treeItem(page, 'TextItem', 'count').click();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expect.poll(() => frames(page)).toBeGreaterThan(0);
  const counted = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(counted + 30);

  // Preview is live, so it follows the game; static mode is back on the screen it held, as zoomed.
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  await preview(page).click();
  await expect.poll(() => drawnText(page)).toContain('live fast');
  await preview(page).click();
  await expect.poll(() => drawnText(page)).toContain('written count');
  await expect(page.getByLabel('Zoom level')).toHaveText('100%');

  await chooseMode(page, 'Live');
  await expect.poll(() => drawnText(page)).toContain('live fast');
  await chooseMode(page, 'Static');
  await expect.poll(() => drawnText(page)).toBe('written fast');

  // By hand: a screen with layers, then a layer screen on its own.
  await screen(page, 'Slow').click();
  await expect.poll(() => drawnText(page)).toContain('written below');
  await screen(page, 'Popup').click();
  await expect.poll(() => drawnText(page)).toBe('written popup');
  // Picked by hand, it stays in live too, whatever the game did meanwhile.
  await openTestValues(page);
  await speed(page).fill('0');
  await speed(page).blur();
  await page.evaluate(`new Promise((resolve) => {
    let left = 10;
    const next = () => (left-- > 0 ? requestAnimationFrame(next) : resolve());
    next();
  })`);
  await chooseMode(page, 'Live');
  await expect.poll(() => drawnText(page)).toContain('live popup');
  await expect.poll(() => drawnText(page)).not.toContain('live fast');
  await expect(screen(page, 'Popup')).toHaveAttribute('aria-pressed', 'true');
});

test('a test value switches the screen at once, typed or dragged', async ({ page }) => {
  await openTestValues(page);
  await speed(page).fill('200');
  await expect.poll(() => drawnText(page)).toContain('live fast');
  await expect(speed(page)).toBeFocused();
  await speed(page).fill('0');
  await expect(screen(page, 'Slow')).toHaveAttribute('aria-pressed', 'true');

  // Also to let go of a screen picked by hand.
  await screen(page, 'Popup').click();
  await expect(screen(page, 'Popup')).toHaveAttribute('aria-pressed', 'true');
  const thumb = page
    .getByRole('group', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .getByRole('slider');
  const box = await thumb.boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + box.height / 2, { steps: 5 });
  await expect(screen(page, 'Fast')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect(screen(page, 'Fast')).toHaveAttribute('aria-pressed', 'true');
});

test('S switches the mode, except while typing or with a modifier', async ({ page }) => {
  await page.keyboard.press('s');
  await expect(modeRadio(page, 'Static')).toBeChecked();
  await page.keyboard.press('Shift+S');
  await expect(modeRadio(page, 'Live')).toBeChecked();
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Alt+s');
  await expect(modeRadio(page, 'Live')).toBeChecked();

  await toggle(treeItem(page, 'Layer', 'rows'));
  await treeItem(page, 'TextItem', 'row').press('F2');
  await page.keyboard.type('sss');
  await expect(modeRadio(page, 'Live')).toBeChecked();
  await page.keyboard.press('Escape');
  await openTestValues(page);
  await speed(page).press('s');
  await expect(modeRadio(page, 'Live')).toBeChecked();

  // A layout without Latin letters: the key in the same place.
  await page.evaluate(
    `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ы', code: 'KeyS', bubbles: true }))`,
  );
  await expect(modeRadio(page, 'Static')).toBeChecked();
});
