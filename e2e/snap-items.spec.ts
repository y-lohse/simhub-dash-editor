import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, itemIn, keys, moveTo, open, press } from './canvas';

const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));

expectNoConsoleErrors();

const position = (page: Page) => page.getByTestId('move-position');
const lines = (page: Page) => page.getByTestId('snap-line');

test('snap a dragged copy to the original and temporarily release it with Ctrl', async ({
  page,
}) => {
  await open(page, moving);
  await page.keyboard.down('Alt');
  await press(page, 100, 80);
  await moveTo(page, 223, 82);
  await expect(position(page)).toHaveText('Left 160, Top 40');
  await expect(page.locator('[data-testid="snap-line"][data-axis="x"][data-at="160"]')).toHaveCount(
    1,
  );

  await page.keyboard.down('Control');
  await expect(position(page)).toHaveText('Left 163, Top 42');
  await expect(lines(page)).toHaveCount(0);
  await page.keyboard.up('Control');
  await expect(position(page)).toHaveText('Left 160, Top 40');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(lines(page)).toHaveCount(0);

  const file = await exported(page, 'Moving.djson');
  const box = { Left: 40, Top: 40, Width: 120, Height: 80 };
  expect(itemIn(file, 'box')).toMatchObject(box);
  expect(itemIn(file, 'box 2')).toMatchObject({ ...box, Left: 160 });
  await keys(page, 'Control+z');
  const restored = await exported(page, 'Moving.djson');
  expect(itemIn(restored, 'box')).toMatchObject(box);
  expect(restored).not.toContain('box 2');
});
