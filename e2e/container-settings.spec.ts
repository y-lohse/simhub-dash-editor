import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';

// A 400 × 300 screen with a layer "rows" holding a white mark, a group "stack" with two boxes at
// their own places, and a widget "panel" showing the first of the two screens of One.djson (blue,
// then red), passing it a value. Two.djson has one green screen, holding a widget of One.djson.
const fixture = fileURLToPath(new URL('./fixtures/Containers', import.meta.url));
const original = readFileSync(`${fixture}/Containers.djson`, 'utf8');

/** The colour at a place of the screen, in base pixels. */
const colourAt = (page: Page, x: number, y: number) =>
  page.getByRole('img', { name: 'Screen preview' }).evaluate(
    // A string-free function would need the DOM types, which e2e/ compiles without.
    (element, at) => {
      const canvas = element as unknown as {
        width: number;
        getContext: (kind: '2d') => {
          getImageData: (x: number, y: number, w: number, h: number) => { data: number[] };
        };
      };
      const scale = canvas.width / 400;
      const { data } = canvas.getContext('2d').getImageData(at.x * scale, at.y * scale, 1, 1);
      return Array.from(data).slice(0, 3).join();
    },
    { x, y },
  );

const WHITE = '255,255,255';
const BLACK = '0,0,0';
const MAGENTA = '255,0,255';
const CYAN = '0,255,255';
const BLUE = '0,0,255';
const RED = '255,0,0';
const GREEN = '0,255,0';

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const list = (page: Page, name: string) => panel(page).getByRole('combobox', { name, exact: true });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
const undo = async (page: Page) => {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
};

type Json = Record<string, unknown>;
const isDashboard = (value: unknown): value is { Screens: { Items: Json[] }[] } =>
  typeof value === 'object' && value !== null && 'Screens' in value;

/** The item named `name`, as JSON text so that key order counts. */
function item(text: string, name: string): string {
  const value: unknown = JSON.parse(text);
  if (!isDashboard(value)) throw new Error('Not a dashboard');
  return JSON.stringify(value.Screens[0]?.Items.find((entry) => entry['Name'] === name));
}

function changed(name: string, change: Json): string {
  return JSON.stringify({ ...(JSON.parse(item(original, name)) as Json), ...change });
}

async function exported(page: Page, name: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const entry = Object.keys(files).find((key) => key.endsWith('Containers.djson'));
  const bytes = entry === undefined ? undefined : files[entry];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return item(strFromU8(bytes), name);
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
  await expect.poll(() => colourAt(page, 200, 180)).toBe(BLUE);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('a layer’s copies and distances change the canvas, undo and export', async ({ page }) => {
  await treeItem(page, 'Layer', 'rows').click();
  await enter(page, 'Extra copies', '2');
  await expect.poll(() => colourAt(page, 25, 80)).toBe(WHITE);
  await enter(page, 'Vertical distance', '50');
  await enter(page, 'Horizontal distance', '40');
  await expect.poll(() => colourAt(page, 105, 120)).toBe(WHITE);

  expect(await exported(page, 'rows')).toBe(
    JSON.stringify({
      ...(JSON.parse(item(original, 'rows')) as Json),
      Repetitions: 2,
      RepeatTopOffset: 50,
      RepeatLeftOffset: 40,
    }),
  );

  await undo(page);
  await undo(page);
  await undo(page);
  await expect.poll(() => colourAt(page, 25, 80)).toBe(BLACK);
  expect(await exported(page, 'rows')).toBe(item(original, 'rows'));
});

test('a group’s placement, alignment, padding and margins', async ({ page }) => {
  // Many steps, for a slow machine.
  test.slow();
  await treeItem(page, 'GroupItem', 'stack').click();
  await expect(list(page, 'Start from')).toHaveCount(0);
  await expect(list(page, 'Item align')).toHaveCount(0);

  await list(page, 'Placement').selectOption('In a column');
  // The second box goes under the first and keeps its own place across.
  await expect.poll(() => colourAt(page, 230, 40)).toBe(CYAN);
  await list(page, 'Item align').selectOption('Right');
  await expect.poll(() => colourAt(page, 330, 20)).toBe(MAGENTA);
  await list(page, 'Start from').selectOption('Bottom');
  await expect.poll(() => colourAt(page, 330, 80)).toBe(MAGENTA);

  await list(page, 'Placement').selectOption('In a row');
  await expect(list(page, 'Start from')).toHaveValue('2');
  await list(page, 'Start from').selectOption('Left');
  await expect.poll(() => colourAt(page, 200, 60)).toBe(CYAN);
  await enter(page, 'Inner padding', '10');
  await panel(page).getByRole('button', { name: 'Edit item margin one by one' }).click();
  await enter(page, 'Item margin left', '5');
  await expect.poll(() => colourAt(page, 167, 25)).toBe(MAGENTA);
  await expect.poll(() => colourAt(page, 162, 25)).toBe(BLACK);
  await expect(panel(page).getByRole('region', { name: 'Other formulas' })).toHaveCount(0);

  expect(await exported(page, 'stack')).toBe(
    changed('stack', {
      ChildsPositioning: 2,
      GroupPadding: { PaddingTop: 10, PaddingRight: 10, PaddingBottom: 10, PaddingLeft: 10 },
      ChildsMargin: { MarginLeft: 5 },
      // The column's alignment is kept, though a row does not use it.
      ChildAlignmentHorizontal: 3,
    }),
  );

  // The margin, the padding, the side and the placement, one step each.
  for (let step = 0; step < 4; step++) await undo(page);
  await expect(list(page, 'Placement')).toHaveValue('1');
  await expect.poll(() => colourAt(page, 330, 80)).toBe(MAGENTA);
});

test('a widget’s screen and file change the canvas, undo and export', async ({ page }) => {
  await treeItem(page, 'WidgetItem', 'panel').click();
  const passed = panel(page).getByRole('group', { name: 'Values passed to the widget' });
  await expect(passed).toContainText('Side');
  await expect(passed).toContainText("'left'");
  await expect(passed.getByRole('textbox')).toHaveCount(0);

  await expect(list(page, 'First screen').locator('option')).toHaveText(['Blue', 'Red']);
  await list(page, 'First screen').selectOption('Red');
  await expect.poll(() => colourAt(page, 200, 180)).toBe(RED);

  // Two.djson has no second screen: the first one is taken in the same step.
  await list(page, 'Widget file').selectOption('Two.djson');
  // The wider widget is centred in the box and cut off at its sides.
  await expect.poll(() => colourAt(page, 170, 180)).toBe(GREEN);
  await expect(list(page, 'First screen').locator('option:checked')).toHaveText('Green');
  expect(await exported(page, 'panel')).toBe(changed('panel', { FileName: 'Two.djson' }));

  await undo(page);
  await expect.poll(() => colourAt(page, 200, 180)).toBe(RED);
  await undo(page);
  await expect.poll(() => colourAt(page, 200, 180)).toBe(BLUE);
  expect(await exported(page, 'panel')).toBe(item(original, 'panel'));
});

test('a widget that would contain itself cannot be chosen', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Screens' }).getByText('Green').click();
  await treeItem(page, 'WidgetItem', 'inner').click();
  await expect(panel(page)).toContainText('Two.djson cannot be chosen: it would contain itself.');
  await expect(list(page, 'Widget file').locator('option[disabled]')).toHaveText(['Two.djson']);
});
