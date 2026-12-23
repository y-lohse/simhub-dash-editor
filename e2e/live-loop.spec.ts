import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems, status } from './editor';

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

const draws = async (page: Page) => Number(await page.evaluate('window.screenDraws'));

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

async function openLive(page: Page, screen: string) {
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(live);
  await page
    .getByRole('list', { name: 'Screens of Live.djson' })
    .getByRole('button', { name: screen })
    .click();
}

test('a formula that depends on time keeps changing the canvas', async ({ page }) => {
  await openLive(page, 'Blinking');
  // blink('a', 200, true) drives the white box's Visible: white, then the black background.
  const seen = new Set<number>();
  await expect
    .poll(
      async () => {
        seen.add(await centreRed(page));
        return seen.has(255) && seen.has(0);
      },
      { intervals: [50], timeout: 5000 },
    )
    .toBe(true);
});

test('an item with BlinkEnabled alternates on the canvas', async ({ page }) => {
  await openLive(page, 'Item blink');
  // The white box blinks every 200 ms over the black background.
  const seen: number[] = [];
  await expect
    .poll(
      async () => {
        const red = await centreRed(page);
        if (red !== seen.at(-1)) seen.push(red);
        return seen.filter((value) => value === 255 || value === 0).length;
      },
      { intervals: [50], timeout: 5000 },
    )
    .toBeGreaterThanOrEqual(4);
});

test('a static screen is not redrawn while idle, a live one is', async ({ page }) => {
  await openLive(page, 'Static');
  await expect.poll(() => centreRed(page)).toBe(0xd4);
  const settled = await draws(page);
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBe(settled);

  await page
    .getByRole('list', { name: 'Screens of Live.djson' })
    .getByRole('button', { name: 'Blinking' })
    .click();
  const before = await draws(page);
  await page.waitForTimeout(1000);
  // Blinking every 200 ms makes at least five changes a second.
  expect(await draws(page)).toBeGreaterThanOrEqual(before + 5);
});

test('a screen bound to constant formulas is not redrawn while idle, a blinking one is', async ({
  page,
}) => {
  await openLive(page, 'Bound');
  // The bound background colour shows that the formulas apply.
  await expect.poll(() => centreRed(page)).toBe(0x31);
  await openProblems(page);
  await expect(
    page.getByRole('region', { name: 'Formula problems' }).getByRole('heading'),
  ).toHaveText('Formula problems (0)');
  // Closing the list gives the canvas its room back; let that redraw happen.
  await status(page).getByRole('button', { expanded: true }).click();
  await page.waitForTimeout(500);
  const settled = await draws(page);
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBe(settled);

  await page
    .getByRole('list', { name: 'Screens of Live.djson' })
    .getByRole('button', { name: 'Blinking' })
    .click();
  const before = await draws(page);
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBeGreaterThanOrEqual(before + 5);
});

test('the live loop pauses while the page is hidden', async ({ page }) => {
  await openLive(page, 'Blinking');
  await expect.poll(() => draws(page)).toBeGreaterThan(5);
  await page.evaluate(
    `window.pageHidden = true; document.dispatchEvent(new Event('visibilitychange'))`,
  );
  // A draw already on its way when the page hid may still land.
  await page.waitForTimeout(100);
  const hidden = await draws(page);
  await page.waitForTimeout(1000);
  expect(await draws(page)).toBe(hidden);

  await page.evaluate(
    `window.pageHidden = false; document.dispatchEvent(new Event('visibilitychange'))`,
  );
  await expect.poll(() => draws(page)).toBeGreaterThan(hidden + 5);
});

test('a broken formula is listed with its location', async ({ page }) => {
  await openLive(page, 'Broken');
  await openProblems(page);
  const problems = page.getByRole('region', { name: 'Formula problems' });
  await expect(problems.getByRole('heading')).toHaveText('Formula problems (1)');
  await expect(problems.getByRole('listitem')).toHaveText([
    /^Live\.djson › Broken › RectangleItem "broken box" › Width: syntax error at \d+: .+/,
  ]);

  await page
    .getByRole('list', { name: 'Screens of Live.djson' })
    .getByRole('button', { name: 'Static' })
    .click();
  await expect(problems.getByRole('heading')).toHaveText('Formula problems (0)');
  await expect(problems.getByRole('listitem')).toHaveCount(0);
});
