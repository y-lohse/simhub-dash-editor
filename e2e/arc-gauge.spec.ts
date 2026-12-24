import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  drag,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  open,
  selected,
} from './canvas';
import { items, openTestValues, treeItem } from './editor';

// An 800 × 480 screen with two arc gauges of 200 × 200, red over blue: "gauge" at 40,40 (a
// quarter of a full circle) and "bound" at 400,40 (the top half, its value the car's speed).
const fixture = fileURLToPath(new URL('./fixtures/ArcGauge', import.meta.url));
const original = readFileSync(`${fixture}/ArcGauge.djson`, 'utf8');

const RED = 'ff0000';
const BLUE = '0000ff';
const BLACK = '000000';

/** The preview's colour `degrees` clockwise from the top, at `radius` around a base point. */
const pixel = (page: Page, x: number, y: number, degrees: number, radius = 90) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const angle = ${String(degrees)} * Math.PI / 180;
    const data = canvas.getContext('2d').getImageData(
      Math.floor((${String(x)} + ${String(radius)} * Math.sin(angle)) * scale),
      Math.floor((${String(y)} - ${String(radius)} * Math.cos(angle)) * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
/** On the ring of "gauge". */
const onGauge = (page: Page, degrees: number, colour: string, radius = 90) =>
  expect.poll(() => pixel(page, 140, 140, degrees, radius)).toBe(colour);
const onBound = (page: Page, degrees: number, colour: string) =>
  expect.poll(() => pixel(page, 500, 140, degrees)).toBe(colour);

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const own = (page: Page) => panel(page).getByRole('region', { name: 'Arc gauge', exact: true });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
const flip = (page: Page, name: string) =>
  panel(page).getByRole('switch', { name }).click({ force: true });

const item = async (page: Page, name: string) =>
  JSON.stringify(itemIn(await exported(page, 'ArcGauge.djson'), name));
const changed = (name: string, change: object) =>
  JSON.stringify({ ...itemIn(original, name), ...change });

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await open(page, fixture);
  await onGauge(page, 45, RED);
});

test('every setting changes the canvas, exports as written and undoes', async ({ page }) => {
  test.slow();
  expect(await item(page, 'gauge')).toBe(changed('gauge', {}));
  await treeItem(page, 'ArcGaugeItem', 'gauge').click();
  await expect(own(page)).toBeVisible();
  await expect(field(page, 'ValueSweep')).toHaveCount(0);

  await enter(page, 'Value', '50');
  await onGauge(page, 135, RED);
  await enter(page, 'Maximum', '200');
  await onGauge(page, 135, BLUE);
  await enter(page, 'Minimum', '-200');
  await onGauge(page, 135, RED);
  // Now (50 + 200) of 400, so 62.5 %; in 2 steps, a half.
  await onGauge(page, 200, RED);
  await enter(page, 'Steps', '2');
  await onGauge(page, 200, BLUE);
  await enter(page, 'Arc colour', '#FF00FF00');
  await onGauge(page, 45, '00ff00');
  await enter(page, 'Unfilled colour', '#FFFFFF00');
  await onGauge(page, 270, 'ffff00');
  await panel(page)
    .getByRole('combobox', { name: 'Direction', exact: true })
    .selectOption('Counter-clockwise');
  await onGauge(page, 45, 'ffff00');
  await onGauge(page, 270, '00ff00');
  await enter(page, 'Start angle (°)', '90');
  await onGauge(page, 45, '00ff00');
  await enter(page, 'Arc length (°)', '90');
  await onGauge(page, 270, BLACK);
  await flip(page, 'Full circle behind');
  await onGauge(page, 270, '808080');
  await enter(page, 'Full circle colour', '#FFFF00FF');
  await onGauge(page, 270, 'ff00ff');
  await onGauge(page, 270, BLACK, 70);
  await enter(page, 'Thickness', '40');
  await onGauge(page, 270, 'ff00ff', 70);
  await enter(page, 'Width', '300');
  // A circle of 200 in the middle of the box, then an ellipse of 300 × 200 around 190,140.
  await onGauge(page, 270, BLACK, 139);
  await flip(page, 'Stretch to an ellipse');
  await expect.poll(() => pixel(page, 190, 140, 270, 130)).toBe('ff00ff');

  expect(await item(page, 'gauge')).toBe(
    changed('gauge', {
      ArcThickness: 40,
      UseEllipse: true,
      SweepMinValue: -200,
      SweepMaxValue: 200,
      Value: 50,
      SweepStartAngle: 90,
      SweepAngle: 90,
      SweepAngleCounterClockWise: true,
      SweepRangeSteps: 2,
      SweepBackgroundColor: '#FFFFFF00',
      SweepColor: '#FF00FF00',
      CompleteCircleEnabled: true,
      CompleteCircleColor: '#FFFF00FF',
      Width: 300,
    }),
  );
  await page.evaluate('document.activeElement.blur()');
  for (let step = 0; step < 14; step++) await keys(page, 'Control+z');
  await onGauge(page, 45, RED);
  await onGauge(page, 135, BLUE);
  expect(await item(page, 'gauge')).toBe(changed('gauge', {}));
});

test('a bound value moves the arc live', async ({ page }) => {
  await treeItem(page, 'ArcGaugeItem', 'bound').click();
  await expect(own(page).getByRole('group', { name: 'Value', exact: true })).toBeVisible();
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await onBound(page, -80, BLUE);
  await speed.fill('50');
  await onBound(page, -10, RED);
  await onBound(page, 10, BLUE);
  await speed.fill('100');
  await onBound(page, 80, RED);
  await speed.fill('0');
  await onBound(page, -80, BLUE);
  expect(await item(page, 'bound')).toBe(changed('bound', {}));
});

test('it is selected, moved, resized, copied and locked like other items', async ({ page }) => {
  // The middle of the ring is part of the item's box.
  await click(page, 140, 140);
  await expect(selected(page)).toHaveCount(1);
  await expect(treeItem(page, 'ArcGaugeItem', 'gauge')).toHaveAttribute('aria-selected', 'true');
  await keys(page, 'ArrowRight', 'ArrowDown', 'Control+Alt+ArrowRight');
  expect(await item(page, 'gauge')).toBe(changed('gauge', { Left: 41, Top: 41, Width: 201 }));
  await expect(page.getByTestId('resize-handle')).toHaveCount(8);

  await keys(page, 'Control+c', 'Control+v');
  await expect(items(page).getByRole('treeitem', { name: /ArcGaugeItem gauge/ })).toHaveCount(2);
  await keys(page, 'Control+z');
  await expect(items(page).getByRole('treeitem', { name: /ArcGaugeItem gauge/ })).toHaveCount(1);

  await page.getByRole('button', { name: 'Lock gauge', exact: true }).click();
  await click(page, 700, 400);
  await expect(selected(page)).toHaveCount(0);
  await drag(page, [140, 140], [240, 240]);
  expect(await item(page, 'gauge')).toBe(
    changed('gauge', { Left: 41, Top: 41, Width: 201, IsFreezed: true }),
  );
});
