import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';

// An 800 × 480 screen: the ellipse "lamp", the rectangle "plate", the images "icon" (of "red",
// 16 × 16) and "lost" (of an image the dashboard lacks), the gradients "fade" (red to blue, level,
// with undeclared keys) and "flat" (a solid brush), and the gauges "bar" (half full) and "bound"
// (its value has a formula). The other image, "blue", is described as 32 × 16.
const fixture = fileURLToPath(new URL('./fixtures/ShapeSettings', import.meta.url));
const original = readFileSync(`${fixture}/ShapeSettings.djson`, 'utf8');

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
const list = (page: Page, name: string) => panel(page).getByRole('combobox', { name, exact: true });
const own = (page: Page, name: string) => panel(page).getByRole('region', { name, exact: true });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
const undo = async (page: Page) => {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
};
const chooseImage = async (page: Page, field: string, name: string) => {
  await list(page, field).click();
  await page.getByRole('option', { name, exact: true }).click();
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const isExported = (value: unknown): value is { Screens: { Items: Json[] }[] } =>
  isObject(value) && 'Screens' in value;

/** The item named `name` of a dashboard's text. */
function item(text: string, name: string): Json {
  const value: unknown = JSON.parse(text);
  if (!isExported(value)) throw new Error('Not a dashboard');
  const found = value.Screens[0]?.Items.find((entry) => entry['Name'] === name);
  if (found === undefined) throw new Error(`No item ${name}`);
  return found;
}

/** As JSON text, so that key order counts. */
const changed = (name: string, change: Json, without: string[] = []) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries({ ...item(original, name), ...change }).filter(
        ([key]) => !without.includes(key),
      ),
    ),
  );

async function exported(page: Page, name: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const entry = Object.keys(files).find((key) => key.endsWith('.djson'));
  const bytes = entry === undefined ? undefined : files[entry];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return JSON.stringify(item(strFromU8(bytes), name));
}

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expectPixel(page, 70, 70, 'ff0000');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('an ellipse: fill and outline change the canvas, undo and export', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'plate').click();
  await expect(field(page, 'Name')).toHaveValue('plate');
  await expect(own(page, 'Rectangle')).toHaveCount(0);

  await treeItem(page, 'EllipseItem', 'lamp').click();
  await enter(page, 'Fill', '#ff0000ff');
  await expectPixel(page, 70, 70, '0000ff');
  await enter(page, 'Outline', '#FFFFFFFF');
  await enter(page, 'Outline thickness', '20');
  await expectPixel(page, 30, 70, 'ffffff');
  expect(await exported(page, 'lamp')).toBe(
    changed('lamp', {
      FillColor: '#FF0000FF',
      EllipseColor: '#FFFFFFFF',
      EllipseThickness: 20,
    }),
  );

  await undo(page);
  await undo(page);
  await undo(page);
  await expectPixel(page, 70, 70, 'ff0000');
  expect(await exported(page, 'lamp')).toBe(changed('lamp', {}));
});

test('an image: picture and automatic size change the canvas, undo and export', async ({
  page,
}) => {
  test.slow();
  await treeItem(page, 'ImageItem', 'icon').click();
  await chooseImage(page, 'Image', 'blue');
  await expectPixel(page, 310, 70, '0000ff');

  await panel(page).getByRole('switch', { name: 'Automatic size' }).click({ force: true });
  // 32 × 16 as described, not the 16 × 8 pixels.
  await expectPixel(page, 290, 34, '0000ff');
  await expectPixel(page, 310, 70, '000000');
  await expect(field(page, 'Width')).toHaveValue('32');
  await enter(page, 'Scale', '3');
  await expectPixel(page, 350, 60, '0000ff');
  expect(await exported(page, 'icon')).toBe(
    changed('icon', {
      Image: 'blue',
      AutoSize: true,
      Width: 96,
      Height: 48,
      AutoSizeScale: 3,
    }),
  );
  await enter(page, 'Scale', '1');
  await panel(page).getByRole('switch', { name: 'Automatic size' }).click({ force: true });
  expect(await exported(page, 'icon')).toBe(
    changed('icon', { Image: 'blue', Width: 32, Height: 16 }),
  );

  for (let step = 0; step < 5; step++) await undo(page);
  await expectPixel(page, 310, 70, 'ff0000');
  expect(await exported(page, 'icon')).toBe(changed('icon', {}));
});

test('a missing image stays shown with a warning, until another or none is chosen', async ({
  page,
}) => {
  await treeItem(page, 'ImageItem', 'lost').click();
  const warning = panel(page).getByText('The dashboard has no image called “gone”.');
  await expect(warning).toBeVisible();
  await expect(list(page, 'Image')).toHaveValue('gone');
  expect(await exported(page, 'lost')).toBe(changed('lost', {}));

  await list(page, 'Image').click();
  const options = page.getByRole('option');
  await expect(options).toHaveText(['No image', 'red', 'blue', 'gone', 'Add image…']);
  await expect(options.filter({ hasText: 'red' }).locator('img')).toHaveJSProperty(
    'naturalWidth',
    16,
  );
  // Esc closes the list and leaves the item selected.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(treeItem(page, 'ImageItem', 'lost')).toHaveAttribute('aria-selected', 'true');

  await chooseImage(page, 'Image', 'No image');
  await expect(warning).toHaveCount(0);
  expect(await exported(page, 'lost')).toBe(changed('lost', {}, ['Image']));
});

test('a gradient: stops and direction change the canvas, one drag is one step', async ({
  page,
}) => {
  test.slow();
  await treeItem(page, 'GradientItem', 'fade').click();
  await expectPixel(page, 219, 210, '0100fe');
  const stops = () => panel(page).getByRole('group', { name: /^Stop/ });
  await expect(stops()).toHaveCount(2);
  await expect(panel(page).getByRole('button', { name: 'Remove stop 1' })).toBeDisabled();

  await enter(page, 'Stop 2 colour', '#FF00FF00');
  await expectPixel(page, 219, 210, '01fe00');

  // Dragged to the middle of its slider, in several moves.
  const thumb = panel(page).getByRole('slider', { name: 'Stop 2 position' });
  await thumb.scrollIntoViewIfNeeded();
  const box = await thumb.boundingBox();
  const start = await panel(page).getByRole('slider', { name: 'Stop 1 position' }).boundingBox();
  if (box === null || start === null) throw new Error('No slider');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move((box.x + start.x) / 2 + box.width / 2, box.y + box.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(thumb).toHaveAttribute('aria-valuenow', /^(49|50|51)$/);
  await expectPixel(page, 180, 210, '00ff00');
  await undo(page);
  await expect(thumb).toHaveAttribute('aria-valuenow', '100');
  await expectPixel(page, 219, 210, '01fe00');

  await panel(page).getByRole('button', { name: 'Add stop' }).click();
  await expect(stops()).toHaveCount(3);
  await enter(page, 'Stop 2 colour', '#FFFFFFFF');
  await expectPixel(page, 120, 210, 'fefffe');
  await list(page, 'Direction').selectOption('Top to bottom');
  // The top row is the first stop's red.
  await expect.poll(() => pixel(page, 120, 160)).toMatch(/^f[ef]0.0.$/);

  const brush = item(original, 'fade')['Color'];
  if (!isObject(brush) || !isObject(brush['LinearGradientBrush'])) throw new Error('No brush');
  const linear = brush['LinearGradientBrush'];
  const Color = {
    LinearGradientBrush: {
      ...linear,
      '@StartPoint': '0.5,0',
      '@EndPoint': '0.5,1',
      'LinearGradientBrush.GradientStops': {
        GradientStop: [
          { '@xmlns:a': 'kept', '@Color': '#FFFF0000', '@Offset': '0' },
          { '@Color': '#FFFFFFFF', '@Offset': '0.5' },
          { '@Color': '#FF00FF00', '@xmlns:b': 'kept too', '@Offset': '1' },
        ],
      },
    },
  };
  expect(await exported(page, 'fade')).toBe(changed('fade', { Color }));

  await panel(page).getByRole('button', { name: 'Remove stop 2' }).click();
  await expect(stops()).toHaveCount(2);
  for (let step = 0; step < 5; step++) await undo(page);
  await expectPixel(page, 219, 210, '0100fe');
  expect(await exported(page, 'fade')).toBe(changed('fade', {}));
});

test('a brush of another kind is shown as not editable and kept', async ({ page }) => {
  await treeItem(page, 'GradientItem', 'flat').click();
  await expect(own(page, 'Gradient')).toContainText('This brush cannot be edited here');
  await expect(panel(page).getByRole('button', { name: 'Add stop' })).toHaveCount(0);
  expect(await exported(page, 'flat')).toBe(changed('flat', {}));
});

test('a linear gauge: its settings change the canvas, undo and export', async ({ page }) => {
  test.slow();
  await treeItem(page, 'LinearGaugeItem', 'bar').click();
  await expect(field(page, 'PAW')).toHaveCount(0);
  await expectPixel(page, 330, 210, 'ffff00');
  await expectPixel(page, 390, 210, '404040');

  await enter(page, 'Value', '80');
  await expectPixel(page, 390, 210, 'ffff00');
  await enter(page, 'Maximum', '200');
  await expectPixel(page, 390, 210, '404040');
  await list(page, 'Fills from').selectOption('Right or top');
  await expectPixel(page, 390, 210, 'ffff00');
  await expectPixel(page, 330, 210, '404040');
  await list(page, 'Orientation').selectOption('Vertical');
  await expectPixel(page, 270, 170, 'ffff00');
  await expectPixel(page, 270, 250, '404040');
  // 40 % in 3 steps is a third.
  await enter(page, 'Steps', '3');
  await expectPixel(page, 270, 195, '404040');
  await panel(page).getByRole('switch', { name: 'Alternate style' }).click({ force: true });
  await expectPixel(page, 270, 170, '00ff00');
  await chooseImage(page, 'Background image', 'red');
  await expectPixel(page, 270, 250, 'ff0000');
  await chooseImage(page, 'Fill image', 'blue');
  await expectPixel(page, 270, 170, '0000ff');

  expect(await exported(page, 'bar')).toBe(
    changed('bar', {
      Value: 80,
      Maximum: 200,
      GaugeAlignment: 2,
      GaugeOrientation: 1,
      Steps: 3,
      UseAlternateStyle: true,
      BackgroundImage: 'red',
      GaugeImage: 'blue',
    }),
  );
  for (let step = 0; step < 8; step++) await undo(page);
  await expectPixel(page, 390, 210, '404040');
  expect(await exported(page, 'bar')).toBe(changed('bar', {}));
});

test('a setting with a formula shows it in place, and not among the others', async ({ page }) => {
  await treeItem(page, 'LinearGaugeItem', 'bound').click();
  await expect(
    own(page, 'Linear gauge').getByRole('group', { name: 'Value', exact: true }),
  ).toBeVisible();
  await expect(panel(page).getByRole('region', { name: 'Other formulas' })).toHaveCount(0);
});
