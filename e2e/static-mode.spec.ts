import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openTestValues, screenRow, treeItem } from './editor';

// Two screens the speed switches between, "Slow" (under 100) and "Fast". "Slow" has "count", which
// shows a variable counting the frames; "blinker", which blinks; a repeated layer "rows"; and
// names the layer screens "Below" and "Above". "Popup" is an overlay that is always on. Every text
// writes "written …" and has a formula that shows something else.
const dashboard = fileURLToPath(new URL('./fixtures/Static', import.meta.url));

// Strings, not functions: e2e/ compiles without the DOM types. Records the last draw of the screen
// canvas.
const instrument = `
  window.drawn = [];
  const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
    get() { return width.get.call(this); },
    set(value) {
      if (this.getAttribute('aria-label') === 'Screen preview') window.drawn = [];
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

const mode = (page: Page) => page.getByRole('radiogroup', { name: 'Canvas mode' });
const speed = (page: Page) =>
  page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });

expectNoConsoleErrors();

test('live mode runs the formulas and follows the game, static draws the file', async ({
  page,
}) => {
  await page.addInitScript(instrument);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(dashboard);
  await expect.poll(() => drawnText(page)).toContain('live popup');

  await page.keyboard.press('s');
  await expect(mode(page).getByRole('radio', { name: 'Static' })).toBeChecked();
  // The layer's original and its one copy, and the named layer screens; no overlay.
  await expect
    .poll(() => drawnText(page))
    .toBe('written below | written count | written row | written row | written above');

  // The game moves on; the screen does not.
  await openTestValues(page);
  await speed(page).fill('200');
  await speed(page).blur();
  await expect(screenRow(page, 'Slow')).toHaveAttribute('aria-selected', 'true');

  // An edit shows.
  await treeItem(page, 'TextItem', 'count').click();
  await page.getByRole('tab', { name: 'Properties' }).click();
  const text = page.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('edited');
  await text.blur();
  await expect.poll(() => drawnText(page)).toContain('edited');

  await mode(page).getByText('Live', { exact: true }).click();
  await expect.poll(() => drawnText(page)).toContain('live fast');
  await expect(screenRow(page, 'Fast')).toHaveAttribute('aria-selected', 'true');

  // A test value acts while it is still being typed.
  await openTestValues(page);
  await speed(page).fill('0');
  await expect(screenRow(page, 'Slow')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => drawnText(page)).toContain('live popup');
  await expect(speed(page)).toBeFocused();
});
