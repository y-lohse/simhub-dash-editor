import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './canvas';
import { treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/TextSettings', import.meta.url));
// A string, not a function: e2e/ compiles without the DOM types. Records the last draw of the
// screen canvas.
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
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
    if (this.canvas.getAttribute('aria-label') === 'Screen preview') window.drawn.push({ text, x: Math.round(x), font: this.font });
    return fillText.call(this, text, x, y);
  };
`;

interface Drawn {
  text: string;
  x: number;
  font: string;
}

const drawn = (page: Page) => page.evaluate<Drawn[]>('window.drawn');
const drawnAs = async (page: Page, text: string) =>
  (await drawn(page)).find((run) => run.text === text);

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const list = (page: Page, name: string) => panel(page).getByRole('combobox', { name, exact: true });
const typography = (page: Page) => panel(page).getByRole('region', { name: 'Typography' });
const italic = (page: Page) => typography(page).getByRole('button', { name: 'Italic' });
const align = (page: Page, name: string) =>
  typography(page).locator('label').filter({ hasText: name });
expectNoConsoleErrors();

test('changing the font, size, style and alignment redraws the text', async ({ page }) => {
  await page.addInitScript(instrument);
  await open(page, fixture);
  await treeItem(page, 'TextItem', 'title').click();
  const hello = () => drawnAs(page, 'Hello');
  await expect.poll(async () => (await hello())?.font).toContain('Turret Road');
  await field(page, 'Font').or(list(page, 'Font')).click();
  await page.getByRole('listbox').getByText('D-DIN DINCondensed').click();
  await field(page, 'Size').fill('60');
  await field(page, 'Size').press('Enter');
  await italic(page).click();
  await expect.poll(async () => (await hello())?.font).toMatch(/italic.*60px.*D-DIN DINCondensed/);
  const left = (await hello())?.x;
  if (left === undefined) throw new Error('Text not drawn');
  await align(page, 'Right').click();
  await expect.poll(async () => (await hello())?.x).toBeGreaterThan(left);
});
