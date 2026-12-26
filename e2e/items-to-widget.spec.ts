import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, exported, expectNoConsoleErrors, frame, itemIn, keys, open } from './canvas';
import { items, toggle, topLevelItems, treeItem } from './editor';

const revision = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);
// A layer drawing four rows with their numbers, a rectangle with formulas that cannot be read, and a
// locked one.
const board = fileURLToPath(new URL('./fixtures/IntoWidget', import.meta.url));

expectNoConsoleErrors();
test.slow();
// Wide enough for each screen at 100 %, where a dashboard pixel is one canvas pixel.
test.use({ viewport: { width: 1900, height: 1000 } });

const row = (page: Page, name: string) => items(page).getByText(name, { exact: true });
const menu = (page: Page) => page.getByRole('menu');
const entry = (page: Page) => menu(page).getByRole('menuitem', { name: 'Turn into a widget…' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Turn into a widget' });
const name = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name' });
const files = (page: Page) =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('heading', { level: 3 });

async function openAt100(page: Page, folder: string, width: number) {
  await open(page, folder);
  await keys(page, 'ControlOrMeta+0');
  await expect(canvas(page)).toHaveAttribute('width', String(width));
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBe(width);
}

// The canvas itself is read, without the outlines drawn over it, and compared in the page.
const READ = `(() => { const c = document.querySelector('[aria-label="Screen preview"]');
  return c.getContext('2d').getImageData(0, 0, c.width, c.height); })()`;

async function remember(page: Page) {
  await frame(page);
  await frame(page);
  await page.evaluate(`window.before = ${READ}`);
}

/** Waits until every pixel of the canvas, down to the line `height`, is as it was remembered. */
async function expectSame(page: Page, height = Infinity) {
  await frame(page);
  await frame(page);
  await expect
    .poll(() =>
      page.evaluate<number>(`(() => {
        const before = window.before.data, now = ${READ};
        const end = Math.min(before.length, ${String(height)} * now.width * 4);
        let off = 0;
        for (let i = 0; i < end; i += 1) if (before[i] !== now.data[i]) off += 1;
        return off;
      })()`),
    )
    .toBe(0);
}

async function askFor(page: Page, item: string) {
  await row(page, item).click({ button: 'right' });
  await entry(page).click();
  await expect(name(page)).toBeFocused();
}

test('the gear block of Revision Endurance looks the same, live and static', async ({ page }) => {
  await openAt100(page, revision, 1024);
  // The owner's file has it locked, and a locked item stays where it is.
  const gear = treeItem(page, 'GroupItem', 'Gear');
  await row(page, 'Gear').click();
  await expect(gear).toHaveAttribute('aria-selected', 'true');
  await keys(page, 'ControlOrMeta+Shift+l');
  await expect(gear.getByRole('button', { name: /^Lock Gear/ })).toHaveCount(1);
  const original = await exported(page, 'Revision Endurance.djson');
  await remember(page);
  await askFor(page, 'Gear');
  await expect(dialog(page)).toContainText('153 × 242');
  await expect(dialog(page).getByRole('list')).toHaveCount(0);
  await name(page).fill('Setting');
  await keys(page, 'Enter');
  await expect(dialog(page)).toContainText('There is already a widget called “Setting”.');
  await name(page).fill('Gear Block');
  await keys(page, 'Enter');

  const made = treeItem(page, 'WidgetItem', 'Gear Block');
  await expect(made).toHaveAttribute('aria-selected', 'true');
  await expect(files(page).filter({ hasText: 'Gear Block.djson' })).toHaveCount(1);
  await expectSame(page);
  const main = await exported(page, 'Revision Endurance.djson');
  expect(itemIn(main, 'Gear Block')).toMatchObject({ Left: 522, Top: 1, Width: 153, Height: 242 });
  const widget = await exported(page, 'Gear Block.djson');
  expect(itemIn(widget, 'gear')).toEqual(itemIn(original, 'gear'));

  await page.getByRole('radiogroup').getByText('Static', { exact: true }).click();
  await expect(made).toHaveAttribute('aria-selected', 'true');
  await frame(page);
  await remember(page);
  await keys(page, 'ControlOrMeta+z');
  await expect(treeItem(page, 'GroupItem', 'Gear')).toHaveAttribute('aria-selected', 'true');
  await expect(files(page).filter({ hasText: 'Gear Block.djson' })).toHaveCount(0);
  await expectSame(page);
  expect(await exported(page, 'Revision Endurance.djson')).toBe(original);
  await keys(page, 'ControlOrMeta+Shift+z');
  await expect(made).toHaveCount(1);
  await expectSame(page);
  expect(await exported(page, 'Revision Endurance.djson')).toBe(main);
});

test('a repeated layer keeps every row, with the menu opened by keyboard', async ({ page }) => {
  await openAt100(page, board, 800);
  await remember(page);
  await row(page, 'rows').click();
  await expect(treeItem(page, 'Layer', 'rows')).toHaveAttribute('aria-selected', 'true');
  await keys(page, 'Shift+F10');
  await expect(menu(page).locator(':focus')).toHaveCount(1);
  // From the first entry to the last.
  await keys(page, 'ArrowDown', 'ArrowUp');
  await expect(entry(page)).toBeFocused();
  await keys(page, 'Enter');
  await expect(name(page)).toBeFocused();
  await page.keyboard.type('Rows');
  await keys(page, 'Enter');
  await expect(treeItem(page, 'WidgetItem', 'Rows')).toHaveAttribute('aria-selected', 'true');
  await expectSame(page);
  expect(itemIn(await exported(page, 'Rows.djson'), 'bar')).toMatchObject({
    Bindings: { Width: { Formula: { Expression: 'repeatindex() * 40 + [variable.Step]' } } },
  });
});

test('the row inside a repeated layer gets its number, and the dialog says what is lost', async ({
  page,
}) => {
  await openAt100(page, board, 800);
  const original = await exported(page, 'IntoWidget.djson');
  await remember(page);
  await toggle(treeItem(page, 'Layer', 'rows'));
  await row(page, 'line').click();
  await row(page, 'bar').click({ modifiers: ['ControlOrMeta'] });
  await row(page, 'number').click({ modifiers: ['ControlOrMeta'] });
  await askFor(page, 'bar');
  await expect(dialog(page).getByRole('list', { name: 'Changes' })).toContainText(
    'The other copies of “rows” will lack these items.',
  );
  await name(page).fill('Row');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(treeItem(page, 'WidgetItem', 'Row')).toHaveAttribute('aria-selected', 'true');
  // The first row ends at 70, the second starts at 80.
  await expectSame(page, 75);
  expect(itemIn(await exported(page, 'IntoWidget.djson'), 'Row')['Variables']).toMatchObject({
    DashboardVariables: [
      { VariableName: 'Step', ValueExpression: { Expression: '[variable.Step]' } },
      { VariableName: 'RepeatIndex', ValueExpression: { Expression: 'repeatindex()' } },
    ],
  });
  await keys(page, 'ControlOrMeta+z');
  await expect(row(page, 'line')).toHaveCount(1);
  await expectSame(page);
  expect(await exported(page, 'IntoWidget.djson')).toBe(original);
});

test('formulas that cannot be read are listed, and cancelling changes nothing', async ({
  page,
}) => {
  await openAt100(page, board, 800);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  await page.mouse.click(box.x + 450, box.y + 45, { button: 'right' });
  await entry(page).click();
  await expect(name(page)).toBeFocused();
  await expect(
    dialog(page).getByRole('list', { name: 'Formulas' }).getByRole('listitem'),
  ).toHaveText([
    '“script” › Opacity: it is JavaScript, which the editor does not read.',
    '“script” › Visible: it computes the name of a variable.',
  ]);
  await keys(page, 'Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(topLevelItems(page)).toHaveCount(3);
  await expect(files(page)).toHaveCount(1);
});

test('the menu says why locked items cannot, and all of it is in a small window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, board);
  await row(page, 'held').click({ button: 'right' });
  await expect(entry(page)).toHaveAttribute('data-disabled');
  await expect(menu(page)).toContainText('Locked items cannot be moved out of their container.');
  await expect(menu(page)).toBeInViewport({ ratio: 1 });
});
