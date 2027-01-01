import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  moveTo,
  open,
  press,
} from './canvas';

const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));
const unsupported = fileURLToPath(new URL('./fixtures/Unsupported', import.meta.url));

expectNoConsoleErrors();

const position = (page: Page) => page.getByTestId('move-position');

async function expectPosition(page: Page, name: string, left: number, top: number) {
  const item = itemIn(await exported(page, 'Moving.djson'), name);
  expect([item['Left'], item['Top']]).toEqual([left, top]);
}

test('drag from a typed position, undo the drag and move with arrows', async ({ page }) => {
  await open(page, unsupported);
  const before = await exported(page, 'Unsupported.djson');
  expect(before).toContain('"Left":400,"Top":40');
  // Static mode lets us change the radar's Left without replacing its formula.
  await keys(page, 's');
  await click(page, 460, 100);
  const left = page
    .getByLabel('Inspected item')
    .getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('410');
  await keys(page, 'ArrowLeft', 'ArrowUp');
  await expect(left).toHaveValue('411');

  await press(page, 460, 100);
  await moveTo(page, 480, 140);
  await keys(page, 'Control+z');
  await moveTo(page, 490, 160);
  await expect(position(page)).toHaveText('Left 441, Top 100');
  await page.mouse.up();
  await expect(left).toHaveValue('441');
  await keys(page, 'Control+z');
  await expect(left).toHaveValue('411');
  await keys(page, 'ArrowRight', 'Shift+ArrowDown');
  expect(await exported(page, 'Unsupported.djson')).toBe(
    before.replace('"Left":400,"Top":40', '"Left":412,"Top":50'),
  );
});

test('a drag ends cleanly: outside the window, on a lost pointer, on another edit', async ({
  page,
}) => {
  await open(page, moving);
  // Released outside the window.
  await press(page, 100, 80);
  await page.mouse.move(-20, -20, { steps: 3 });
  await expect(position(page)).toBeVisible();
  await page.mouse.up();
  await expect(position(page)).toHaveCount(0);
  const outside = itemIn(await exported(page, 'Moving.djson'), 'box');
  expect(outside['Left']).toBeLessThan(0);
  expect(outside['Top']).toBeLessThan(0);
  await keys(page, 'Control+z');
  await expectPosition(page, 'box', 40, 40);

  await press(page, 100, 80);
  await moveTo(page, 120, 80);
  // The mouse is pointer 1.
  await page.evaluate(
    `document.querySelector('[data-testid="selection-layer"]').releasePointerCapture(1)`,
  );
  await moveTo(page, 160, 80);
  await expect(position(page)).toHaveCount(0);
  await page.mouse.up();
  await expectPosition(page, 'box', 60, 40);

  const width = page.getByLabel('Inspected item').getByRole('textbox', { name: 'Width' });
  await press(page, 120, 80);
  await moveTo(page, 130, 80);
  await width.fill('90');
  await width.blur();
  await expect(position(page)).toHaveCount(0);
  await moveTo(page, 200, 80);
  await page.mouse.up();
  const item = itemIn(await exported(page, 'Moving.djson'), 'box');
  expect([item['Left'], item['Width']]).toEqual([70, 90]);
});
