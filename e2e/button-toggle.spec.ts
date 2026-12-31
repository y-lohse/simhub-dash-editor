import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { at, expectNoConsoleErrors, exported, keys, open, press } from './canvas';
import { withoutUserFiles } from './user-files';

// An 800 × 480 screen of 100 × 100 buttons, white, and blue when pressed: the toggle buttons
// "first" at 20,20 and "second" at 140,20, "momentary" at 260,20, a toggle repeated at 20,140 and
// 140,140, and a widget holding one at 20,260 and again at 140,260.
const fixture = fileURLToPath(new URL('./fixtures/Toggle', import.meta.url));
const other = fileURLToPath(new URL('./fixtures/Button', import.meta.url));

const OFF = 'ffffff';
const ON = '0000ff';
const FIRST = [70, 70] as const;
const SECOND = [190, 70] as const;
const MOMENTARY = [310, 70] as const;
const COPIES = [
  [70, 190],
  [190, 190],
] as const;
const WIDGETS = [
  [70, 310],
  [190, 310],
] as const;

const pixel = (page: Page, [x, y]: readonly [number, number]) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.floor(${String(x)} * scale), Math.floor(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
const shows = async (page: Page, points: readonly (readonly [number, number])[], on: string[]) => {
  for (const [index, point] of points.entries()) {
    await expect.poll(() => pixel(page, point)).toBe(on[index]);
  }
};
const clickOn = async (page: Page, [x, y]: readonly [number, number]) => {
  await press(page, x, y);
  await page.mouse.up();
};

const holdB = async (page: Page) => {
  await page.keyboard.down('b');
  await expect(page.getByTestId('press-layer')).toBeVisible();
};

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await withoutUserFiles(page);
  await open(page, fixture);
  await shows(page, [FIRST], [OFF]);
});

test('a toggle button stays pressed until it is clicked again, each on its own', async ({
  page,
}) => {
  await holdB(page);
  await clickOn(page, FIRST);
  await shows(page, [FIRST, SECOND], [ON, OFF]);
  await clickOn(page, SECOND);
  await shows(page, [FIRST, SECOND], [ON, ON]);
  // A momentary button lets go, and leaves the others as they are.
  await press(page, ...MOMENTARY);
  await shows(page, [FIRST, SECOND, MOMENTARY], [ON, ON, ON]);
  await page.mouse.up();
  await shows(page, [FIRST, SECOND, MOMENTARY], [ON, ON, OFF]);
  await clickOn(page, FIRST);
  await shows(page, [FIRST, SECOND], [OFF, ON]);

  // Released off the button: no click, either way.
  for (const [from, after] of [
    [FIRST, OFF],
    [SECOND, ON],
  ] as const) {
    await press(page, from[0], from[1]);
    await shows(page, [from], [ON]);
    await page.mouse.move(...(await at(page, 700, 400)));
    await page.mouse.up();
    await shows(page, [from], [after]);
  }
});

test('copies of a layer and instances of a widget toggle apart', async ({ page }) => {
  await holdB(page);
  await clickOn(page, COPIES[1]);
  await shows(page, COPIES, [OFF, ON]);
  await clickOn(page, WIDGETS[0]);
  await shows(page, WIDGETS, [ON, OFF]);
  await clickOn(page, COPIES[0]);
  await clickOn(page, WIDGETS[1]);
  await shows(page, [...COPIES, ...WIDGETS], [ON, ON, ON, ON]);
});

test('a toggle stays on after B, until another dashboard is opened', async ({ page }) => {
  const before = await exported(page, 'Toggle.djson');
  await holdB(page);
  await clickOn(page, FIRST);
  await clickOn(page, WIDGETS[0]);
  await page.keyboard.up('b');
  await expect(page.getByTestId('press-layer')).toHaveCount(0);
  await shows(page, [FIRST, WIDGETS[0]], [ON, ON]);
  // Nothing to undo, and nothing of it in the dashboard.
  await keys(page, 'Control+z');
  expect(await exported(page, 'Toggle.djson')).toBe(before);

  // Static mode draws the file, and going back finds them as they were.
  await keys(page, 's');
  await shows(page, [FIRST, WIDGETS[0]], [OFF, OFF]);
  await keys(page, 's');
  await shows(page, [FIRST, WIDGETS[0]], [ON, ON]);

  await page.getByRole('button', { name: 'File' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();
  await (await chooser).setFiles(other);
  await expect(page.getByRole('banner').getByRole('heading')).toHaveText('Button');
  await page.getByRole('button', { name: 'File' }).click();
  const back = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();
  await (await back).setFiles(fixture);
  await expect(page.getByRole('banner').getByRole('heading')).toHaveText('Toggle');
  await shows(page, [FIRST, WIDGETS[0]], [OFF, OFF]);
});
