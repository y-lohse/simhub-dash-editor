import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  at,
  click,
  drag,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  moveTo,
  open,
  press,
  selected,
} from './canvas';
import { items, openProblems, treeItem } from './editor';

// An 800 × 480 screen with four buttons of 200 × 160 showing "arrow", held down "ring": "held" at
// 40,40 with a yellow square in its corner, "disabled" at 300,40, "hidden" at 40,260, "library" at
// 300,260 with one of SimHub's own images; and the rectangle "loose" at 560,40.
const fixture = fileURLToPath(new URL('./fixtures/Button', import.meta.url));
const original = readFileSync(`${fixture}/Button.djson`, 'utf8');

const WHITE = 'ffffff';
const BROWN = '804000';

const pixel = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null) return '';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.floor(${String(x)} * scale), Math.floor(${String(y)} * scale), 1, 1).data;
    return [...data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
  })()`);
const shows = (page: Page, x: number, y: number, colour: string) =>
  expect.poll(() => pixel(page, x, y)).toBe(colour);
// The middle of each button: the arrow's white, or the background through the ring.
const held = (page: Page, colour: string) => shows(page, 140, 120, colour);
// The arrow's white at half over its own background.
const disabledColour = 'c0a080';

const panel = (page: Page) => page.getByLabel('Inspected item');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const choice = (page: Page, name: string) =>
  panel(page).getByRole('combobox', { name, exact: true });
const enter = async (page: Page, name: string, value: string) => {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
};
const recorder = (page: Page) => panel(page).getByRole('button', { name: 'Simulated key' });
const record = async (page: Page, key: string) => {
  await recorder(page).click();
  await expect(recorder(page)).toHaveText('Press a key…');
  await keys(page, key);
};
/** Out of the panel's fields, then `times` undos. */
const undo = async (page: Page, times: number) => {
  await page.evaluate('document.activeElement.blur()');
  for (let step = 0; step < times; step++) await keys(page, 'Control+z');
};

const item = async (page: Page, name: string) =>
  JSON.stringify(itemIn(await exported(page, 'Button.djson'), name));
const changed = (name: string, change: object) =>
  JSON.stringify({ ...itemIn(original, name), ...change });
const NO_KEY = { Win: false, Ctrl: false, Alt: false, Shift: false };

expectNoConsoleErrors();

test.beforeEach(async ({ page }) => {
  await open(page, fixture);
  await held(page, WHITE);
});

const pressLayer = (page: Page) => page.getByTestId('press-layer');
const holdB = async (page: Page) => {
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toBeVisible();
};
const releaseB = async (page: Page) => {
  await page.keyboard.up('b');
  await expect(pressLayer(page)).toHaveCount(0);
};
const loose = (page: Page) => treeItem(page, 'RectangleItem', 'loose');
const onlyLooseSelected = async (page: Page) => {
  await expect(loose(page)).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveCount(1);
};

test('with B held, a button shows its pressed look while it is held', async ({ page }) => {
  await holdB(page);
  await held(page, WHITE);
  await press(page, 140, 120);
  await held(page, BROWN);
  // Also off the button, until the release.
  await page.mouse.move(...(await at(page, 700, 400)));
  await held(page, BROWN);
  await page.mouse.up();
  await held(page, WHITE);

  // Released outside the window.
  await press(page, 140, 120);
  await held(page, BROWN);
  await page.mouse.move(-10, -10);
  await page.mouse.up();
  await held(page, WHITE);

  // The window loses the focus without any release.
  await press(page, 140, 120);
  await held(page, BROWN);
  await page.evaluate("window.dispatchEvent(new Event('blur'))");
  await expect(pressLayer(page)).toHaveCount(0);
  await held(page, WHITE);
  await page.mouse.up();
  await page.keyboard.up('b');

  // Static mode ends it too, and nothing is left held on the way back.
  await holdB(page);
  await press(page, 140, 120);
  await held(page, BROWN);
  await keys(page, 's');
  await expect(pressLayer(page)).toHaveCount(0);
  await keys(page, 's');
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  await expect(pressLayer(page)).toHaveCount(0);
  await held(page, WHITE);
  await page.mouse.up();
  await page.keyboard.up('b');

  // Cmd and the like can swallow the release of B.
  for (const modifier of ['Control', 'Meta', 'Alt']) {
    await holdB(page);
    await keys(page, modifier);
    await expect(pressLayer(page)).toHaveCount(0);
    await page.keyboard.up('b');
  }

  await undo(page, 1);
  expect(await item(page, 'held')).toBe(changed('held', {}));
});

test('with B held the pointer selects, moves and outlines nothing', async ({ page }) => {
  const before = await exported(page, 'Button.djson');
  await loose(page).click();
  await onlyLooseSelected(page);
  await holdB(page);
  await page.mouse.move(...(await at(page, 140, 120)));
  await expect(pressLayer(page)).toHaveCSS('cursor', 'pointer');
  await expect(page.getByTestId('hover-outline')).toHaveCount(0);
  await click(page, 140, 120);
  await click(page, 700, 400);
  await expect(pressLayer(page)).toHaveCSS('cursor', 'default');
  await drag(page, [140, 120], [300, 400]);
  // The selected rectangle itself, and from nothing across everything.
  await drag(page, [590, 70], [700, 300]);
  await drag(page, [780, 460], [20, 20]);
  await page.mouse.click(...(await at(page, 140, 120)), { button: 'right' });
  await onlyLooseSelected(page);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await releaseB(page);
  await onlyLooseSelected(page);
  expect(await exported(page, 'Button.djson')).toBe(before);
});

test('B let go with the button still down selects and drags nothing', async ({ page }) => {
  const before = await exported(page, 'Button.djson');
  await loose(page).click();
  // On a button, and on an empty place.
  for (const [x, y] of [
    [140, 120],
    [780, 460],
  ] as const) {
    await holdB(page);
    await press(page, x, y);
    await releaseB(page);
    await held(page, WHITE);
    await moveTo(page, 20, 20);
    await expect(page.getByTestId('selection-box')).toHaveCount(0);
    await page.mouse.up();
    await onlyLooseSelected(page);
  }
  expect(await exported(page, 'Button.djson')).toBe(before);
});

test('B does nothing in static mode, a text field or a menu, or with a modifier', async ({
  page,
}) => {
  const down = async () => {
    await page.keyboard.down('b');
    await expect(pressLayer(page)).toHaveCount(0);
    await page.keyboard.up('b');
  };
  await keys(page, 's');
  await expect(page.getByRole('radio', { name: 'Static' })).toBeChecked();
  await down();
  await keys(page, 's');
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();
  // Not held over from static mode.
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toBeVisible();
  await releaseB(page);

  for (const modifier of ['Shift', 'Control', 'Meta', 'Alt']) {
    await page.keyboard.down(modifier);
    await down();
    await page.keyboard.up(modifier);
  }

  await loose(page).click();
  await field(page, 'Left').focus();
  await down();

  await page.getByRole('button', { name: 'File' }).click();
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await down();
});

test('B during a drag leaves the drag to go on', async ({ page }) => {
  // A box that selects, drawn from an empty place.
  await press(page, 780, 460);
  await moveTo(page, 700, 300);
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toHaveCount(0);
  await moveTo(page, 580, 60);
  await page.mouse.up();
  await page.keyboard.up('b');
  await onlyLooseSelected(page);

  await press(page, 590, 70);
  await moveTo(page, 590, 150);
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toHaveCount(0);
  await moveTo(page, 590, 250);
  await page.mouse.up();
  // The key repeating after the drag does not start it either.
  await page.keyboard.down('b');
  await expect(pressLayer(page)).toHaveCount(0);
  await page.keyboard.up('b');
  await expect
    .poll(async () => itemIn(await exported(page, 'Button.djson'), 'loose'))
    .toMatchObject({ Left: 560, Top: 220 });
});

test('the properties of a button say how to try it, in live mode', async ({ page }) => {
  const hint = panel(page).getByText('Hold B and click to try the button.');
  await treeItem(page, 'ButtonItem', 'held').click();
  await expect(hint).toBeVisible();
  await keys(page, 's');
  await expect(page.getByRole('radio', { name: 'Static' })).toBeChecked();
  await expect(hint).toHaveCount(0);
  await keys(page, 's');
  await loose(page).click();
  await expect(field(page, 'Left')).toHaveValue('560');
  await expect(hint).toHaveCount(0);
});

test('a disabled or hidden button does not react, and a click elsewhere neither', async ({
  page,
}) => {
  await shows(page, 400, 120, disabledColour);
  await holdB(page);
  await press(page, 400, 120);
  // The press is let through: the next one shows that the canvas has been drawn since.
  await shows(page, 400, 120, disabledColour);
  await page.mouse.up();
  await press(page, 140, 340);
  await shows(page, 140, 340, '000000');
  await page.mouse.up();
  await press(page, 140, 120);
  await held(page, BROWN);
  await shows(page, 400, 120, disabledColour);
  await page.mouse.up();
});

test('without B a click selects the button, and what it holds is reached', async ({ page }) => {
  await click(page, 140, 120);
  await expect(selected(page)).toHaveCount(1);
  await expect(treeItem(page, 'ButtonItem', 'held')).toHaveAttribute('aria-selected', 'true');
  await held(page, WHITE);
  await click(page, 55, 55);
  await expect(treeItem(page, 'ButtonItem', 'held')).toHaveAttribute('aria-selected', 'true');
  await page.mouse.dblclick(...(await at(page, 55, 55)));
  await expect(treeItem(page, 'RectangleItem', 'inner')).toHaveAttribute('aria-selected', 'true');
});

test('an item is dragged into a button in the list, stays in place, and is pasted there', async ({
  page,
}) => {
  await treeItem(page, 'ButtonItem', 'disabled').click();
  const row = async (name: RegExp) => {
    const box = await items(page).getByRole('treeitem', { name }).first().boundingBox();
    if (box === null) throw new Error('Not in view');
    return box;
  };
  const from = await row(/RectangleItem loose/);
  const to = await row(/ButtonItem disabled/);
  await page.mouse.move(from.x + 60, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, to.y + to.height / 2);
  await page.mouse.move(from.x + 81, to.y + to.height / 2);
  await page.mouse.up();
  const inside = async () => itemIn(await exported(page, 'Button.djson'), 'disabled')['Childrens'];
  await expect.poll(inside).toMatchObject([{ Name: 'loose', Left: 260, Top: 0 }]);

  await treeItem(page, 'RectangleItem', 'loose').click();
  await keys(page, 'Control+c', 'Control+v');
  await expect.poll(inside).toHaveLength(2);
});

test('every setting is edited, undone and exported', async ({ page }) => {
  test.slow();
  expect(await item(page, 'held')).toBe(changed('held', {}));
  await treeItem(page, 'ButtonItem', 'held').click();
  await expect(panel(page).getByRole('region', { name: 'Button', exact: true })).toBeVisible();
  await expect(recorder(page)).toHaveCount(0);

  await choice(page, 'Action').selectOption('SimHub action');
  await enter(page, 'Action name', 'My.Action');
  await choice(page, 'Action').selectOption('Controller role');
  await expect(field(page, 'Action name')).toHaveCount(0);
  await enter(page, 'Role name', 'Pit');
  expect(await item(page, 'held')).toBe(changed('held', { TriggerControlMapperRoleName: 'Pit' }));
  await choice(page, 'Action').selectOption('Input name');
  await enter(page, 'Input name', 'Go');
  expect(await item(page, 'held')).toBe(changed('held', { TriggerSimHubInputName: 'Go' }));
  await choice(page, 'Action').selectOption('Key press');
  await expect(recorder(page)).toHaveText('Record a key');
  await record(page, 'Control+r');
  await expect(recorder(page)).toHaveText('Ctrl + R');
  expect(await item(page, 'held')).toBe(
    changed('held', {
      SimulateKey: true,
      SimulatedKeyV2: { KeyCode: 82, ...NO_KEY, Ctrl: true },
    }),
  );
  await panel(page).getByText('Shift', { exact: true }).click();
  await expect(recorder(page)).toHaveText('Ctrl + Shift + R');
  await panel(page).getByRole('button', { name: 'Use Esc' }).click();
  await expect(recorder(page)).toHaveText('Ctrl + Shift + Esc');
  // One undo step each: the two picks, the recording, the switch to a key press.
  await undo(page, 4);
  await expect(field(page, 'Input name')).toHaveValue('Go');
  await choice(page, 'Action').selectOption('None');
  expect(await item(page, 'held')).toBe(changed('held', {}));

  await panel(page).getByRole('switch', { name: 'Enabled' }).click({ force: true });
  await shows(page, 140, 120, disabledColour);
  await enter(page, 'Disabled opacity', '100');
  await held(page, WHITE);
  await enter(page, 'Pressed opacity', '40');
  await choice(page, 'Press mode').selectOption('Toggle');
  await choice(page, 'Image').click();
  await page.getByRole('option', { name: 'ring' }).click();
  await held(page, BROWN);
  await choice(page, 'Pressed image').click();
  await page.getByRole('option', { name: 'arrow' }).click();
  await panel(page).getByRole('switch', { name: 'Automatic size' }).click({ force: true });
  // "ring" is 32 × 32.
  await enter(page, 'Scale', '2');
  await shows(page, 140, 120, '000000');
  await choice(page, 'Placement').selectOption('In a row');
  expect(await item(page, 'held')).toBe(
    changed('held', {
      IsEnabled: false,
      Image: 'ring',
      PressedImage: 'arrow',
      Width: 64,
      Height: 64,
      DisabledOpacity: 100,
      PressedOpacity: 40,
      ButtonStyle: 1,
      AutoSize: true,
      AutoSizeScale: 2,
      ChildsPositioning: 2,
    }),
  );
  await undo(page, 9);
  await held(page, WHITE);
  expect(await item(page, 'held')).toBe(changed('held', {}));
});

test('a recorded key reaches no shortcut, and Tab and Esc leave the field', async ({ page }) => {
  await treeItem(page, 'ButtonItem', 'held').click();
  await choice(page, 'Action').selectOption('Key press');
  for (const [key, name] of [
    ['Delete', 'Delete'],
    ['Control+z', 'Ctrl + Z'],
    ['Space', 'Space'],
    ['Enter', 'Enter'],
    ['s', 'S'],
    ['Control+a', 'Ctrl + A'],
  ] as const) {
    await record(page, key);
    await expect(recorder(page)).toHaveText(name);
  }
  await expect(treeItem(page, 'ButtonItem', 'held')).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Live' })).toBeChecked();

  await record(page, 'Escape');
  await expect(recorder(page)).toHaveText('Ctrl + A');
  await expect(selected(page)).toHaveCount(1);
  await record(page, 'Tab');
  await expect(recorder(page)).not.toBeFocused();
  await expect(recorder(page)).toHaveText('Ctrl + A');
});

test("one of SimHub's own images shows a message", async ({ page }) => {
  await openProblems(page);
  await expect(page.getByRole('list', { name: 'Rendering warnings' })).toContainText(
    'comes with SimHub',
  );
  await treeItem(page, 'ButtonItem', 'library').click();
  await expect(panel(page)).toContainText('This image comes with SimHub');
});
