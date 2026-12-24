import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { openTestValues, treeItem } from './editor';

// An 800 × 480 screen: "title" at 100,40 (300 × 80) with an undeclared key and a wrongly typed
// Opacity; "speed", whose Left, Text and top border width have formulas; the rectangle "box" at
// 500,300 (100 × 100); and the empty layer "back".
const fixture = fileURLToPath(new URL('./fixtures/Properties', import.meta.url));
const original = readFileSync(`${fixture}/Properties.djson`, 'utf8');

type Json = Record<string, unknown>;
interface Exported {
  Screens: { Items: Json[] }[];
}

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const card = (page: Page, name: string) => panel(page).getByRole('group', { name, exact: true });
const section = (page: Page, title: string) =>
  panel(page).getByRole('button', { name: new RegExp(`^${title}(\\s*changed)?$`) });
const reset = (page: Page, name: string) =>
  panel(page).getByRole('button', { name: `Reset ${name}`, exact: true });
const select = (page: Page, type: string, name: string) => treeItem(page, type, name).click();
/** Leaves the field, which keeps the undo keys to itself. */
const blur = (page: Page) => page.evaluate('document.activeElement.blur()');
const undo = async (page: Page) => {
  await blur(page);
  await page.keyboard.press('Control+z');
};
const redo = async (page: Page) => {
  await blur(page);
  await page.keyboard.press('Control+Shift+Z');
};
const canvasMode = (page: Page) => page.getByRole('radiogroup', { name: 'Canvas mode' });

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

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const isExported = (value: unknown): value is Exported => isObject(value) && 'Screens' in value;

function parse(text: string): Exported {
  const value: unknown = JSON.parse(text);
  if (!isExported(value)) throw new Error('Not a dashboard');
  return value;
}

function parseProps(text: string): Json {
  const value: unknown = JSON.parse(text);
  if (!isObject(value)) throw new Error('Not an item');
  return value;
}

async function exported(page: Page): Promise<Exported> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const path = await (await download).path();
  const files = unzipSync(readFileSync(path));
  const name = Object.keys(files).find((entry) => entry.endsWith('.djson'));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return parse(strFromU8(bytes));
}

/** The fixture's items, by name, as JSON text so that key order counts. */
function item(dashboard: Exported, name: string): string {
  return JSON.stringify(dashboard.Screens[0]?.Items.find((entry) => entry['Name'] === name));
}
const before = (name: string) => item(parse(original), name);
const changed = (name: string, change: (props: Json) => void) => {
  const props = parseProps(before(name));
  change(props);
  return JSON.stringify(props);
};

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(() => colourAt(page, 510, 310)).toBe('128,128,128');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('position, background and border change the canvas, undo and export', async ({ page }) => {
  await select(page, 'RectangleItem', 'box');

  await field(page, 'Left').fill('500+100');
  await field(page, 'Left').press('Enter');
  await expect(field(page, 'Left')).toHaveValue('600');
  await expect.poll(() => colourAt(page, 690, 310)).toBe('128,128,128');
  await expect.poll(() => colourAt(page, 510, 310)).toBe('0,0,0');

  await field(page, 'Background').fill('#ff0000ff');
  await field(page, 'Background').press('Tab');
  await expect(field(page, 'Background')).toHaveValue('#FF0000FF');
  await expect.poll(() => colourAt(page, 650, 350)).toBe('0,0,255');

  await section(page, 'Border').click();
  await field(page, 'Border width').fill('10');
  await field(page, 'Border width').press('Enter');
  await expect.poll(() => colourAt(page, 605, 350)).toBe('255,255,255');

  expect(item(await exported(page), 'box')).toBe(
    changed('box', (props) => {
      props['Left'] = 600;
      props['BackgroundColor'] = '#FF0000FF';
      props['BorderStyle'] = { BorderTop: 10, BorderRight: 10, BorderBottom: 10, BorderLeft: 10 };
    }),
  );

  // One step each.
  await undo(page);
  await expect.poll(() => colourAt(page, 605, 350)).toBe('0,0,255');
  await undo(page);
  await expect.poll(() => colourAt(page, 650, 350)).toBe('128,128,128');
  await expect(field(page, 'Background')).toHaveValue('#FF808080');
  await undo(page);
  await expect.poll(() => colourAt(page, 510, 310)).toBe('128,128,128');
  await expect(field(page, 'Left')).toHaveValue('500');
  expect(item(await exported(page), 'box')).toBe(before('box'));
  await redo(page);
  await expect(field(page, 'Left')).toHaveValue('600');
});

test('one field or one label drag is one step; Esc and invalid entries write nothing', async ({
  page,
}) => {
  await select(page, 'RectangleItem', 'box');
  const left = field(page, 'Left');

  // Two entries in one visit of the field are one step.
  await left.fill('200');
  await left.press('Enter');
  await left.fill('300');
  await left.press('Enter');
  await field(page, 'Top').fill('100');
  await field(page, 'Top').press('Enter');
  await undo(page);
  await expect(field(page, 'Top')).toHaveValue('300');
  await expect(left).toHaveValue('300');
  await undo(page);
  await expect(left).toHaveValue('500');

  // Esc brings back what was there before the field was entered.
  await left.fill('200');
  await left.press('Enter');
  await left.fill('250');
  await left.press('Escape');
  await expect(left).toHaveValue('500');
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveAttribute('aria-selected', 'true');
  // Nor does it throw away what could be redone before.
  await redo(page);
  await expect(left).toHaveValue('300');
  await undo(page);

  await left.fill('12+');
  await left.press('Tab');
  await expect(left).toHaveValue('500');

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
  await undo(page);
  await expect(field(page, 'Width')).toHaveValue('100');

  // A drag back to where it began leaves no step, and no key that was not there.
  const opacity = panel(page).locator('label', { hasText: /^Opacity$/ });
  const start = await opacity.boundingBox();
  if (start === null) throw new Error('No label');
  const middle = start.y + start.height / 2;
  await page.mouse.move(start.x + 40, middle);
  await page.mouse.down();
  await page.mouse.move(start.x + 10, middle, { steps: 4 });
  await expect(field(page, 'Opacity')).toHaveValue('70');
  await page.mouse.move(start.x + 40, middle, { steps: 4 });
  await page.mouse.up();
  await expect(reset(page, 'opacity')).toHaveCount(0);
  expect(item(await exported(page), 'box')).toBe(before('box'));
});

test('typing in the panel leaves the canvas shortcuts alone', async ({ page }) => {
  await select(page, 'RectangleItem', 'box');
  await field(page, 'Name').fill('');
  await field(page, 'Name').pressSequentially('sS!');
  await expect(canvasMode(page).getByRole('radio', { name: 'Live' })).toBeChecked();
  await field(page, 'Name').press('Enter');
  await expect(treeItem(page, 'RectangleItem', 'sS!')).toBeVisible();
  // Sizes are not negative.
  await field(page, 'Width').fill('-5');
  await field(page, 'Width').press('Enter');
  await expect(field(page, 'Width')).toHaveValue('0');
});

test('nothing typed for one item is written to another', async ({ page }) => {
  await select(page, 'RectangleItem', 'box');
  await field(page, 'Width').fill('111');
  await select(page, 'TextItem', 'title');
  await expect(field(page, 'Width')).toHaveValue('300');
  await select(page, 'RectangleItem', 'box');
  await expect(field(page, 'Width')).toHaveValue('111');

  // A click on the canvas leaves the field first, so the value goes to the item it was typed for.
  await field(page, 'Width').fill('122');
  const canvas = await page.getByRole('img', { name: 'Screen preview' }).boundingBox();
  if (canvas === null) throw new Error('No canvas');
  const scale = canvas.width / 800;
  await page.mouse.click(canvas.x + 250 * scale, canvas.y + 80 * scale);
  await expect(field(page, 'Name')).toHaveValue('title');
  await expect(field(page, 'Width')).toHaveValue('300');

  const dashboard = await exported(page);
  expect(item(dashboard, 'title')).toBe(before('title'));
  expect(item(dashboard, 'box')).toBe(
    changed('box', (props) => {
      props['Width'] = 122;
    }),
  );

  await treeItem(page, 'RectangleItem', 'box').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.getByText('2 items selected.')).toBeVisible();
});

test('defaults are greyed, can be reset, and an unreadable value is replaced', async ({ page }) => {
  await select(page, 'TextItem', 'title');
  await expect(panel(page)).toContainText('The file has "half", which cannot be used.');
  await expect(field(page, 'Rotation')).toHaveValue('0');
  await expect(reset(page, 'rotation')).toHaveCount(0);
  await expect(field(page, 'Opacity')).toHaveValue('');
  await expect(field(page, 'Opacity')).toHaveAttribute('placeholder', 'Not set');

  await field(page, 'Opacity').fill('250');
  await field(page, 'Opacity').press('Enter');
  await expect(field(page, 'Opacity')).toHaveValue('100');
  await expect(panel(page)).not.toContainText('cannot be used');
  await reset(page, 'opacity').click();
  await expect(reset(page, 'opacity')).toHaveCount(0);
  // Width has no known default, so it cannot be reset.
  await expect(reset(page, 'width')).toHaveCount(0);

  expect(item(await exported(page), 'title')).toBe(
    changed('title', (props) => {
      delete props['Opacity'];
    }),
  );
});

test('the colour picker writes #AARRGGBB, all of one opening as one step', async ({ page }) => {
  await select(page, 'RectangleItem', 'box');
  await panel(page).getByRole('button', { name: 'Pick background' }).click();
  const alpha = page.getByRole('slider', { name: 'Opacity' });
  await alpha.press('ArrowLeft');
  await alpha.press('ArrowLeft');
  await expect(field(page, 'Background')).toHaveValue('#E6808080');
  await alpha.press('s');
  await expect(canvasMode(page).getByRole('radio', { name: 'Live' })).toBeChecked();
  await alpha.press('Escape');
  await expect(field(page, 'Background')).toHaveValue('#FF808080');
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveAttribute('aria-selected', 'true');

  await panel(page).getByRole('button', { name: 'Pick background' }).click();
  await alpha.press('ArrowLeft');
  await alpha.press('ArrowLeft');
  await field(page, 'Name').click();
  await undo(page);
  await expect(field(page, 'Background')).toHaveValue('#FF808080');
  expect(item(await exported(page), 'box')).toBe(before('box'));
});

test('a setting with a formula is read-only live and edits its written value in static', async ({
  page,
}) => {
  await openTestValues(page);
  await page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' }).fill('60');
  await page.getByRole('tab', { name: 'Properties' }).click();
  await select(page, 'TextItem', 'speed');

  const left = card(page, 'Left');
  await expect(left.getByLabel('Formula')).toHaveText('[SpeedKmh] + 40');
  await expect(left.getByLabel('Result')).toHaveText('100');
  await expect(left.getByRole('textbox')).toHaveCount(0);
  await expect(field(page, 'Left')).toHaveCount(0);
  await expect(panel(page).getByLabel('Refresh limit')).toHaveText('No refresh limit.');
  // Bound properties without a row of their own.
  await expect(card(page, 'Text').getByLabel('Result')).toHaveText('"now 60"');

  // A formula on one of a set's keys: the set is edited one by one.
  await section(page, 'Border').click();
  await expect(card(page, 'Border width top').getByLabel('Result')).toHaveText('6');
  await expect(field(page, 'Border width')).toHaveCount(0);
  await expect(field(page, 'Border width left')).toHaveValue('0');

  await canvasMode(page).getByText('Static', { exact: true }).click();
  await expect(field(page, 'Left')).toHaveValue('20');
  await expect(field(page, 'Border width')).toHaveAttribute('placeholder', 'Mixed');
  await field(page, 'Left').fill('400');
  await field(page, 'Left').press('Enter');
  await expect.poll(() => colourAt(page, 690, 270)).toBe('0,96,0');

  expect(item(await exported(page), 'speed')).toBe(
    changed('speed', (props) => {
      props['Left'] = 400;
    }),
  );
  await canvasMode(page).getByText('Live', { exact: true }).click();
  await expect(card(page, 'Left').getByLabel('Result')).toHaveText('100');
});

test('a layer offers no position, rotation, background or border', async ({ page }) => {
  await select(page, 'Layer', 'back');
  await expect(field(page, 'Name')).toHaveValue('back');
  await expect(field(page, 'Opacity')).toBeVisible();
  await expect(panel(page).getByRole('switch', { name: 'Visible' })).toBeChecked();
  for (const name of ['Left', 'Top', 'Width', 'Height', 'Rotation', 'Background']) {
    await expect(field(page, name)).toHaveCount(0);
  }
  await expect(section(page, 'Border')).toHaveCount(0);
  await expect(section(page, 'Blinking')).toBeVisible();
  await expect(section(page, 'Update rate')).toBeVisible();
});

test('folded sections stay as they are and mark what is in them', async ({ page }) => {
  await select(page, 'RectangleItem', 'box');
  await expect(section(page, 'Blinking')).toHaveAttribute('aria-expanded', 'false');
  await expect(section(page, 'Blinking')).not.toContainText('●');
  await section(page, 'Blinking').click();
  await select(page, 'TextItem', 'speed');
  await expect(section(page, 'Blinking')).toHaveAttribute('aria-expanded', 'true');
  await expect(section(page, 'Border')).toContainText('●');

  await select(page, 'RectangleItem', 'box');
  await panel(page).getByRole('combobox', { name: 'Starts' }).selectOption('Hidden');
  await expect(section(page, 'Blinking')).toContainText('●');
  await panel(page).getByRole('switch', { name: 'Blink' }).click({ force: true });
  const written = item(await exported(page), 'box');
  expect(written).toBe(
    changed('box', (props) => {
      props['BlinkPhasisInverted'] = true;
      props['BlinkEnabled'] = true;
    }),
  );
});
