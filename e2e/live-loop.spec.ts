import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { screenRow } from './editor';

const live = fileURLToPath(new URL('./fixtures/Live', import.meta.url));

// Counts draws of the screen canvas (each draw sizes its bitmap) and lets a test hide the page.
// A string, because e2e compiles without the DOM types.
const instrument = `
  window.screenDraws = 0;
  const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
    get() { return width.get.call(this); },
    set(value) {
      if (this.getAttribute('aria-label') === 'Screen preview') window.screenDraws++;
      width.set.call(this, value);
    },
  });
  window.pageHidden = false;
  Object.defineProperty(document, 'visibilityState', {
    get: () => (window.pageHidden ? 'hidden' : 'visible'),
  });
`;

const draws = (page: Page) => page.evaluate<number>('window.screenDraws');

/** How often the screen is drawn over 60 animation frames, several blinks long. */
const drawsInAWhile = (page: Page) =>
  page.evaluate<number>(`new Promise((resolve) => {
    const before = window.screenDraws;
    let left = 60;
    const next = () =>
      left-- > 0 ? requestAnimationFrame(next) : resolve(window.screenDraws - before);
    next();
  })`);

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate(
    `window.pageHidden = ${String(hidden)}; document.dispatchEvent(new Event('visibilitychange'))`,
  );

/** The red channel at the centre of the screen canvas. */
const centreRed = async (page: Page) =>
  Number(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return -1;
      const pixel = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
      return pixel.data[0];
    })()`),
  );

expectNoConsoleErrors();

test('an idle screen is not redrawn, and nothing runs while the page is hidden', async ({
  page,
}) => {
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(live);

  // Bound to formulas that give the same every frame.
  await screenRow(page, 'Bound').click();
  await expect.poll(() => centreRed(page)).toBe(0x31);
  await expect.poll(() => drawsInAWhile(page)).toBe(0);

  await screenRow(page, 'Blinking').click();
  const blinking = await draws(page);
  // Not counted per second: a busy machine skips blinks.
  await expect.poll(() => draws(page)).toBeGreaterThanOrEqual(blinking + 5);

  await setHidden(page, true);
  await expect.poll(() => drawsInAWhile(page)).toBe(0);

  await setHidden(page, false);
  const back = await draws(page);
  await expect.poll(() => draws(page)).toBeGreaterThanOrEqual(back + 5);
});
