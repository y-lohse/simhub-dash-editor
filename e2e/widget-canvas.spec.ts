import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { at, expectNoConsoleErrors, exported, itemIn, keys, open, selected } from './canvas';
import { expectCanvasFile, treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));
const GREEN = '0,255,0';
const BLUE = '0,0,255';
const YELLOW = '255,255,0';
const BLACK = '0,0,0';

expectNoConsoleErrors();
const panel = (page: Page) => page.getByLabel('Inspected item');

/** The colour drawn at a point of a dashboard `width` wide, fitted in the canvas area. */
const colourAt = (page: Page, width: number, x: number, y: number) =>
  page.evaluate<string>(`((canvas) => {
    if (!canvas) return '';
    const scale = canvas.width / ${String(width)};
    const { data } = canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1);
    return Array.from(data).slice(0, 3).join();
  })(document.querySelector('[aria-label="Screen preview"]'))`);
const expectColour = (page: Page, width: number, x: number, y: number, colour: string) =>
  expect.poll(() => colourAt(page, width, x, y)).toBe(colour);

async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z');
}

test('open the second copy, edit the widget and return to that copy with Esc', async ({ page }) => {
  await open(page, fixture);
  await expectColour(page, 800, 70, 70, GREEN);
  await expectColour(page, 800, 350, 70, BLUE);
  // Enter the group, then its widget.
  await page.mouse.dblclick(...(await at(page, 350, 70)));
  await expect(selected(page)).toHaveAttribute('data-path', '1.0');
  await page.mouse.dblclick(...(await at(page, 350, 70)));
  await expectCanvasFile(page, 'Dial');
  await expectColour(page, 200, 50, 50, BLUE);
  await expectColour(page, 200, 123, 50, YELLOW);
  await treeItem(page, 'RectangleItem', 'mark').click();
  const left = panel(page).getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('130');
  await left.press('Enter');
  await expectColour(page, 200, 123, 50, BLACK);
  await left.blur();
  // Esc clears the selection first.
  await keys(page, 'Escape');
  await expect(selected(page)).toHaveCount(0);
  await expectCanvasFile(page, 'Dial');
  await keys(page, 'Escape');
  await expectCanvasFile(page, 'Widgets');
  await expect(selected(page)).toHaveAttribute('data-path', '1.0');
  for (const x of [20, 300]) await expectColour(page, 800, x + 123, 70, BLACK);
  await expectColour(page, 800, 20 + 50 + 123, 275, BLACK);
  await undo(page);
  for (const x of [20, 300]) await expectColour(page, 800, x + 123, 70, YELLOW);
  await expectColour(page, 800, 20 + 50 + 123, 275, YELLOW);

  // The returned selection edits this copy's inputs, not the shared widget.
  const original = await exported(page, 'Widgets.djson');
  await page.getByRole('button', { name: 'Stop passing Value' }).click();
  await expectColour(page, 800, 350, 70, '255,0,0');
  await expectColour(page, 800, 70, 70, GREEN);
  await page.getByRole('button', { name: 'Add formula to received value Value' }).click();
  await expect(page.getByRole('textbox', { name: 'Formula text' })).toBeFocused();
  await undo(page);
  await expectColour(page, 800, 350, 70, BLUE);
  expect(itemIn(await exported(page, 'Widgets.djson'), 'right')).toEqual(itemIn(original, 'right'));
});
