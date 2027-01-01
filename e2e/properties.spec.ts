import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './canvas';
import { treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Properties', import.meta.url));
const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
/**
 * The canvas colour at a dashboard point, as `r,g,b`; `none` before the first draw. The fitted
 * canvas is exactly the dashboard.
 */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(${String(x)} * ratio), Math.round(${String(y)} * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

expectNoConsoleErrors();
test.beforeEach(async ({ page }) => {
  await open(page, fixture);
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect.poll(() => colourAt(page, 550, 350)).toBe('128,128,128');
});

test('changing, resetting and undoing opacity redraws the item', async ({ page }) => {
  const opacity = field(page, 'Opacity');
  await opacity.fill('25+25');
  await opacity.press('Enter');
  await expect.poll(() => colourAt(page, 550, 350)).toBe('64,64,64');
  await panel(page).getByRole('button', { name: 'Reset opacity', exact: true }).click();
  await expect(opacity).toHaveValue('100');
  await expect.poll(() => colourAt(page, 550, 350)).toBe('128,128,128');
  await page.keyboard.press('Control+z');
  await expect(opacity).toHaveValue('50');
  await expect.poll(() => colourAt(page, 550, 350)).toBe('64,64,64');
});

test('dragging a label changes the width live in one undo step', async ({ page }) => {
  const label = panel(page).locator('label', { hasText: /^Width$/ });
  const box = await label.boundingBox();
  if (box === null) throw new Error('No label');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 45, y, { steps: 8 });
  await expect(field(page, 'Width')).toHaveValue('140');
  await page.mouse.move(box.x + 65, y, { steps: 4 });
  await page.mouse.up();
  await expect(field(page, 'Width')).toHaveValue('160');
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Width')).toHaveValue('100');
});
