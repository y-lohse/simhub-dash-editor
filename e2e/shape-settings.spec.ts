import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './canvas';
import { treeItem } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/ShapeSettings', import.meta.url));
/** The colour of the screen preview at a point in base pixels. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d')
      .getImageData(Math.round(${String(x)} * scale), Math.round(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
const expectPixel = (page: Page, x: number, y: number, colour: string) =>
  expect.poll(() => pixel(page, x, y)).toBe(colour);

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
expectNoConsoleErrors();

test('editing a shape, a gradient stop and a gauge redraws each on the canvas', async ({
  page,
}) => {
  await open(page, fixture);
  await expectPixel(page, 70, 70, 'ff0000');
  await treeItem(page, 'EllipseItem', 'lamp').click();
  await enter(page, 'Fill', '#ff0000ff');
  await expectPixel(page, 70, 70, '0000ff');
  await treeItem(page, 'GradientItem', 'fade').click();
  await expectPixel(page, 219, 210, '0100fe');
  await enter(page, 'Stop 2 colour', '#FF00FF00');
  await expectPixel(page, 219, 210, '01fe00');

  await treeItem(page, 'LinearGaugeItem', 'bar').click();
  await expectPixel(page, 390, 210, '404040');
  await enter(page, 'Value', '80');
  await expectPixel(page, 390, 210, 'ffff00');
});
