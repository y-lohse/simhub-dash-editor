import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, open, press, selected } from './canvas';

// An 800 × 480 screen of 100 × 100 buttons, white, and blue when pressed: the toggle button
// "first" at 20,20 and "momentary" at 260,20.
const fixture = fileURLToPath(new URL('./fixtures/Toggle', import.meta.url));

const OFF = 'ffffff';
const ON = '0000ff';
const TOGGLE = [70, 70] as const;
const MOMENTARY = [310, 70] as const;

const pixel = (page: Page, [x, y]: readonly [number, number]) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.floor(${String(x)} * scale), Math.floor(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
const shows = (page: Page, point: readonly [number, number], colour: string) =>
  expect.poll(() => pixel(page, point)).toBe(colour);

const pressLayer = (page: Page) => page.getByTestId('press-layer');
const holdB = async (page: Page) => {
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toBeVisible();
};

expectNoConsoleErrors();

test('with B held a button is pressed, and letting go or leaving the window releases it', async ({
  page,
}) => {
  await open(page, fixture);
  await shows(page, MOMENTARY, OFF);
  const before = await exported(page, 'Toggle.djson');
  await holdB(page);

  await press(page, ...MOMENTARY);
  await shows(page, MOMENTARY, ON);
  await page.mouse.up();
  await shows(page, MOMENTARY, OFF);

  // Released outside the window.
  await press(page, ...MOMENTARY);
  await shows(page, MOMENTARY, ON);
  await page.mouse.move(-10, -10);
  await page.mouse.up();
  await shows(page, MOMENTARY, OFF);

  // The window loses the focus without any release.
  await press(page, ...MOMENTARY);
  await shows(page, MOMENTARY, ON);
  await page.evaluate("window.dispatchEvent(new Event('blur'))");
  await expect(pressLayer(page)).toHaveCount(0);
  await shows(page, MOMENTARY, OFF);
  await page.mouse.up();
  await page.keyboard.up('b');

  // B let go first.
  await holdB(page);
  await press(page, ...MOMENTARY);
  await shows(page, MOMENTARY, ON);
  await page.keyboard.up('b');
  await expect(pressLayer(page)).toHaveCount(0);
  await shows(page, MOMENTARY, OFF);
  await page.mouse.up();

  // A toggle button stays on.
  await holdB(page);
  await press(page, ...TOGGLE);
  await page.mouse.up();
  await page.keyboard.up('b');
  await expect(pressLayer(page)).toHaveCount(0);
  await shows(page, TOGGLE, ON);

  // Nothing was selected, and nothing of it is in the dashboard.
  await expect(selected(page)).toHaveCount(0);
  expect(await exported(page, 'Toggle.djson')).toBe(before);
});
