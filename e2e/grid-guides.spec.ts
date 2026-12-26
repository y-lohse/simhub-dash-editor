import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { at, expectNoConsoleErrors, exported, keys, moveTo, open, press } from './canvas';
import { status, treeItem } from './editor';

// An 800 × 480 screen; see move-items.spec.ts.
const moving = fileURLToPath(new URL('./fixtures/Moving', import.meta.url));
// Dial.djson is 200 × 100.
const widgets = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));

expectNoConsoleErrors();
test.slow();
test.use({ viewport: { width: 1600, height: 900 } });

async function openFull(page: Page) {
  await open(page, moving);
  await status(page).getByRole('button', { name: 'Zoom to 100%' }).click();
  await expect(status(page).getByLabel('Zoom level')).toHaveText('100%');
}

const corner = (page: Page) => page.getByRole('button', { name: 'Guides from a grid' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Guides from a grid' });
const input = (page: Page, label: string) =>
  dialog(page).getByRole('textbox', { name: label, exact: true });
const button = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const removeAll = (page: Page) => button(page, 'Remove all guides of this screen');
const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('Saved in this browser');

/** The guides drawn, as "x 10", in the order of their positions. */
const guides = (page: Page) => async () => {
  const names = await page.evaluate<string[]>(
    `[...document.querySelectorAll('[data-guide]')].map((one) => one.ariaLabel)`,
  );
  return names
    .map((name) => `${name.startsWith('Vertical') ? 'x' : 'y'} ${name.split(' at ')[1] ?? ''}`)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
};
const shows = (page: Page, expected: readonly string[]) =>
  expect.poll(guides(page)).toEqual(expected);

async function openDialog(page: Page) {
  await corner(page).click();
  await expect(input(page, 'Columns')).toBeFocused();
}

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await input(page, label).fill(value);
}

async function closed(page: Page) {
  // Until it has faded out, the shortcuts are off.
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function create(page: Page, values: Record<string, string>) {
  await openDialog(page);
  await fill(page, values);
  await button(page, 'Create guides').click();
  await closed(page);
}

/** Types one guide at the ruler. */
async function addTyped(page: Page, at: number) {
  await page.getByRole('button', { name: 'Add a vertical guide' }).focus();
  await keys(page, 'Enter');
  const field = page.getByRole('textbox', { name: 'Left of the guide' });
  await expect(field).toBeFocused();
  await field.fill(String(at));
  await keys(page, 'Enter');
  await expect(page.getByRole('button', { name: `Vertical guide at ${String(at)}` })).toBeFocused();
}

const GRID = {
  Columns: '2',
  Rows: '1',
  'Column gap': '20',
  'Left margin': '10',
  'Right margin': '30',
  'Top margin': '40',
  'Bottom margin': '50',
};
// 800 − 10 − 30 − 20 = 740 for two columns of 370.
const MADE = ['x 10', 'x 380', 'x 400', 'x 770', 'y 40', 'y 430'];

test('a grid is made, one of its guides moved, and both are undone', async ({ page }) => {
  await openFull(page);
  const before = await exported(page, 'Moving.djson');
  await create(page, GRID);
  await shows(page, MADE);
  await expect(corner(page)).toBeFocused();

  await press(page, 380, 460);
  await moveTo(page, 250, 460);
  await page.mouse.up();
  const moved = ['x 10', 'x 250', 'x 400', 'x 770', 'y 40', 'y 430'];
  await shows(page, moved);
  await keys(page, 'Control+z');
  await shows(page, MADE);
  await keys(page, 'Control+z');
  await shows(page, []);
  await keys(page, 'Control+Shift+z', 'Control+Shift+z');
  await shows(page, moved);

  // They are ordinary guides: typed, deleted, kept over a reload, and not exported.
  await page.mouse.dblclick(...(await at(page, 770, 460)));
  const field = page.getByRole('textbox', { name: 'Left of the guide' });
  await expect(field).toHaveValue('770');
  await field.fill('760');
  await keys(page, 'Enter');
  await expect(page.getByRole('button', { name: 'Vertical guide at 760' })).toBeFocused();
  await keys(page, 'Delete');
  await shows(page, ['x 10', 'x 250', 'x 400', 'y 40', 'y 430']);
  await saved(page);
  await page.reload();
  await shows(page, ['x 10', 'x 250', 'x 400', 'y 40', 'y 430']);
  expect(await exported(page, 'Moving.djson')).toBe(before);
});

test('what is typed is only shown: Cancel, Esc, Close and a click beside leave no trace', async ({
  page,
}) => {
  await openFull(page);
  await addTyped(page, 123);
  const ends = [
    () => button(page, 'Cancel').click(),
    () => keys(page, 'Escape'),
    () => button(page, 'Close').click(),
    () => page.mouse.click(400, 500),
  ];
  for (const end of ends) {
    await openDialog(page);
    await shows(page, ['x 123']);
    await fill(page, GRID);
    await shows(page, MADE);
    await end();
    await closed(page);
    await shows(page, ['x 123']);
  }
  // Not even after a reload with the dialog open.
  await openDialog(page);
  await fill(page, GRID);
  await shows(page, MADE);
  // The canvas is beside the dialog, also in a small window.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(async () => (await dialog(page).boundingBox())?.x).toBeLessThan(1000);
  const beside = await dialog(page).boundingBox();
  const right = await page.getByRole('img', { name: 'Screen preview' }).boundingBox();
  if (beside === null || right === null) throw new Error('Not laid out');
  expect(beside.x).toBeGreaterThan(right.x + right.width);
  await saved(page);
  await page.reload();
  await shows(page, ['x 123']);
  // No step was made by any of it.
  await addTyped(page, 200);
  await keys(page, 'Control+z');
  await shows(page, ['x 123']);
});

test('replacing is preselected, adding makes no doubles, and all can be removed', async ({
  page,
}) => {
  await openFull(page);
  await openDialog(page);
  await expect(removeAll(page)).toBeDisabled();
  await expect(dialog(page).getByRole('radio', { name: 'Replace them' })).toBeChecked();
  await keys(page, 'Escape');
  await closed(page);

  const screens = page.getByRole('navigation', { name: 'Screens' }).getByRole('listitem');
  await addTyped(page, 123);
  await addTyped(page, 400);
  await openDialog(page);
  await fill(page, { Columns: '2' });
  await shows(page, ['x 0', 'x 400', 'x 800']);
  await dialog(page).getByRole('radio', { name: 'Keep and add' }).check();
  await shows(page, ['x 0', 'x 123', 'x 400', 'x 800']);
  await button(page, 'Create guides').click();
  await closed(page);
  await shows(page, ['x 0', 'x 123', 'x 400', 'x 800']);
  // One step.
  await keys(page, 'Control+z');
  await shows(page, ['x 123', 'x 400']);
  await keys(page, 'Control+Shift+z');

  // Another screen has its own, which neither replacing nor removing touches.
  await screens.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(screens.nth(1).getByRole('button', { pressed: true })).toBeVisible();
  await create(page, { Rows: '2' });
  await shows(page, ['y 0', 'y 240', 'y 480']);
  await openDialog(page);
  await removeAll(page).click();
  await closed(page);
  await shows(page, []);
  await keys(page, 'Control+z');
  await shows(page, ['y 0', 'y 240', 'y 480']);
  await keys(page, 'Control+Shift+z');
  await shows(page, []);
  await screens.first().getByRole('button').first().click();
  await shows(page, ['x 0', 'x 123', 'x 400', 'x 800']);
});

test('a value that does not fit is said at its field and creates nothing', async ({ page }) => {
  await openFull(page);
  await addTyped(page, 123);
  await openDialog(page);
  const create = button(page, 'Create guides');
  await create.click();
  await expect(input(page, 'Columns')).toHaveAccessibleDescription(
    /Type a number of columns or rows\./,
  );
  for (const [label, value, field, message] of [
    ['Row gap', '2.5', 'Row gap', 'Type a whole number, 0 or more.'],
    ['Top margin', '-4', 'Top margin', 'Type a whole number, 0 or more.'],
    ['Right margin', 'ten', 'Right margin', 'Type a whole number, 0 or more.'],
    ['Left margin', '800', 'Columns', 'Does not fit: margins and gaps leave 0 px.'],
    ['Rows', '101', 'Rows', 'At most 100.'],
  ] as const) {
    await fill(page, { Columns: '3', Rows: '3' });
    await input(page, label).fill(value);
    await expect(input(page, field)).toHaveAttribute('aria-invalid', 'true');
    await expect(input(page, field)).toHaveAccessibleDescription(new RegExp(message));
    await shows(page, ['x 123']);
    await create.click();
    await expect(dialog(page)).toBeVisible();
    await input(page, label).fill('');
  }
  await keys(page, 'Escape');
  await closed(page);
  await shows(page, ['x 123']);
  await keys(page, 'Control+z');
  await shows(page, []);
});

test('the corner button works by keyboard and goes with the rulers', async ({ page }) => {
  await openFull(page);
  await expect(corner(page)).toHaveAttribute('title', 'Guides from a grid');
  for (const key of ['Enter', 'Space']) {
    await corner(page).focus();
    await keys(page, key);
    await expect(input(page, 'Columns')).toBeFocused();
    await input(page, 'Columns').fill('1');
    // Shortcuts are off, also outside a text field: the rulers stay.
    await button(page, 'Cancel').focus();
    await keys(page, 'Shift+R');
    await expect(corner(page)).toBeAttached();
    await input(page, 'Columns').focus();
    await keys(page, 'Enter');
    await closed(page);
    await shows(page, ['x 0', 'x 800']);
    await expect(corner(page)).toBeFocused();
    await keys(page, 'Control+z');
    await shows(page, []);
  }
  await keys(page, 'Shift+R');
  await expect(corner(page)).toHaveCount(0);
  await keys(page, 'Shift+R');
  await expect(corner(page)).toBeVisible();
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(corner(page)).toHaveCount(0);
});

test('an opened widget gets a grid of its own size', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(widgets);
  await expect(treeItem(page, 'WidgetItem', 'left')).toBeVisible({ timeout: 20_000 });
  const nav = page.getByRole('navigation', { name: 'Screens' });
  await nav.getByRole('button', { name: 'Dial.djson', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Opened widget' })).toBeVisible();
  await openDialog(page);
  await expect(dialog(page)).toContainText('200 × 100');
  await fill(page, { Columns: '2', Rows: '2', 'Left margin': '4' });
  await button(page, 'Create guides').click();
  await closed(page);
  await shows(page, ['x 4', 'x 102', 'x 200', 'y 0', 'y 50', 'y 100']);
  await nav
    .getByRole('list')
    .first()
    .getByRole('listitem')
    .first()
    .getByRole('button')
    .first()
    .click();
  await shows(page, []);
});

test('the most columns and rows leave the canvas working', async ({ page }) => {
  await openFull(page);
  await create(page, {
    Columns: '100',
    Rows: '100',
    'Column gap': '2',
    'Row gap': '1',
  });
  await expect(page.locator('[data-guide]')).toHaveCount(400);
  // An item is selected, moved, and a guide dragged, with all of them there.
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(page.getByTestId('selected-outline')).toHaveCount(1);
  const left = page.getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('41');
  await keys(page, 'Enter');
  await expect(left).toHaveValue('41');
  await left.blur();
  const guide = page.getByRole('button', { name: 'Horizontal guide at 480' });
  await press(page, 500, 480);
  await moveTo(page, 500, 440);
  await page.mouse.up();
  await expect(guide).toHaveCount(0);
  await keys(page, 'Control+z', 'Control+z', 'Control+z');
  await shows(page, []);
});
