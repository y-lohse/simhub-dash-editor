import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { png } from '../src/model/test-fixtures/pictures';
import { expectNoConsoleErrors, exported, itemIn, open } from './canvas';
import { treeItem } from './editor';

// An 800 × 480 screen: the texts "first" (red, at 20,40, with an undeclared key), "second" (green,
// at 60,120, Opacity 95) and "third" (hidden, at 100,200, no colour of its own); the text "speed",
// whose Left has a formula; and the rectangle "box" at 500,300. The screen "More" has two gradients
// and two buttons.
const fixture = fileURLToPath(new URL('./fixtures/Several', import.meta.url));
const pictures = fileURLToPath(new URL('./fixtures/ShapeSettings', import.meta.url));
const original = readFileSync(`${fixture}/Several.djson`, 'utf8');

expectNoConsoleErrors();
// Each test exports several times.
test.slow();

const panel = (page: Page) => page.getByLabel('Inspected items');
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true });
const label = (page: Page, name: string) =>
  panel(page).locator('label', { hasText: new RegExp(`^${name}$`) });
const reset = (page: Page, name: string) =>
  panel(page).getByRole('button', { name: `Reset ${name}`, exact: true });
const text = (page: Page) => exported(page, 'Several.djson');
const NAMES = ['first', 'second', 'third'];

async function select(page: Page, ...items: [type: string, name: string][]) {
  for (const [index, [type, name]] of items.entries()) {
    await treeItem(page, type, name).click(index === 0 ? {} : { modifiers: ['ControlOrMeta'] });
    await expect(treeItem(page, type, name)).toHaveAttribute('aria-selected', 'true');
  }
  await expect(panel(page)).toContainText(`${String(items.length)} items selected`);
}
const selectTexts = (page: Page) =>
  select(page, ...NAMES.map((name): [string, string] => ['TextItem', name]));

/** The fields keep the undo keys to themselves. */
async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

const valuesIn = (djson: string, key: string, names = NAMES) =>
  names.map((name) => itemIn(djson, name)[key]);

/** Saves a picture of the editor for the pull request, when a folder for it is given. */
async function picture(page: Page, name: string) {
  const folder = process.env['SCREENSHOTS'];
  if (folder !== undefined) await page.screenshot({ path: `${folder}/${name}.png` });
}

test('three texts are recoloured at once, and one undo brings each colour back', async ({
  page,
}) => {
  await open(page, fixture);
  const before = await text(page);
  await selectTexts(page);
  await expect(panel(page).getByLabel('Types')).toHaveText('Text (3)');
  await expect(field(page, 'Name')).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: /formula/i })).toHaveCount(0);
  await expect(panel(page).getByText('Select a single item to add or edit a formula.')).toHaveCount(
    1,
  );
  const colour = field(page, 'Text colour');
  await expect(colour).toHaveValue('');
  await expect(colour).toHaveAttribute('placeholder', 'Mixed');
  await expect(field(page, 'Width')).toHaveValue('300');
  await colour.scrollIntoViewIfNeeded();
  await picture(page, 'three-texts');

  // Looking into a mixed field changes nothing.
  await colour.focus();
  await colour.press('Enter');
  await colour.press('Tab');
  expect(await text(page)).toBe(before);

  await colour.fill('#FF00FFFF');
  await colour.press('Enter');
  await expect(colour).toHaveValue('#FF00FFFF');
  expect(valuesIn(await text(page), 'TextColor')).toEqual(NAMES.map(() => '#FF00FFFF'));
  await undo(page);
  await expect(colour).toHaveAttribute('placeholder', 'Mixed');
  await expect(colour).toHaveValue('');
  expect(await text(page)).toBe(before);

  // Reset is offered as some have a colour, and takes it from all.
  await reset(page, 'text colour').click();
  await expect(colour).toHaveValue('#FFFFFFFF');
  await expect(reset(page, 'text colour')).toHaveCount(0);
  expect(valuesIn(await text(page), 'TextColor')).toEqual([undefined, undefined, undefined]);
  await undo(page);
  await expect(colour).toHaveValue('');
  expect(await text(page)).toBe(before);
});

test('one use of the colour picker is one step, and Esc takes it back', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  await selectTexts(page);
  const pick = panel(page).getByRole('button', { name: 'Pick text colour' });
  await pick.click();
  const alpha = page.getByRole('slider', { name: 'Opacity', exact: true });
  // Starts from the first item's colour, not from a transparent one.
  await alpha.press('ArrowLeft');
  await expect(field(page, 'Text colour')).toHaveValue('#F2FF0000');
  await alpha.press('ArrowLeft');
  await expect(field(page, 'Text colour')).toHaveValue('#E6FF0000');
  await alpha.press('Escape');
  await expect(field(page, 'Text colour')).toHaveValue('');
  expect(await text(page)).toBe(before);

  await pick.click();
  await alpha.focus();
  // The second comes before the page has drawn the first, as with a key held on a busy machine.
  await page.evaluate(`
    for (let press = 0; press < 2; press++) {
      const init = { key: 'ArrowLeft', code: 'ArrowLeft', bubbles: true, cancelable: true };
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', init));
    }
  `);
  await expect(field(page, 'Text colour')).toHaveValue('#E6FF0000');
  await field(page, 'Left').click();
  await undo(page);
  await expect(field(page, 'Text colour')).toHaveValue('');
  expect(await text(page)).toBe(before);
});

test('+10 and a dragged label change each item from its own value', async ({ page }) => {
  await open(page, fixture);
  const before = await text(page);
  await selectTexts(page);
  const left = field(page, 'Left');
  const twice = async () => {
    for (const amount of ['+10', '+-20']) {
      await left.fill(amount);
      await left.press('Enter');
      await expect(left).toHaveValue('');
    }
  };
  await twice();
  expect(valuesIn(await text(page), 'Left')).toEqual([10, 50, 90]);
  // One visit of the field is one step, and Esc takes all of it back.
  await undo(page);
  expect(await text(page)).toBe(before);
  await twice();
  await left.press('Escape');
  expect(await text(page)).toBe(before);

  await left.fill('-10');
  await left.press('Enter');
  await expect(left).toHaveValue('-10');
  expect(valuesIn(await text(page), 'Left')).toEqual([-10, -10, -10]);
  await undo(page);
  await expect(left).toHaveValue('');

  // Opacity ends at 100 for each by itself: they have 100, 95 and 100.
  const box = await label(page, 'Opacity').boundingBox();
  if (box === null) throw new Error('No label');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 30, y);
  await page.mouse.down();
  await page.mouse.move(box.x, y, { steps: 6 });
  await page.mouse.move(box.x + 34, y, { steps: 6 });
  await page.mouse.move(box.x + 10, y, { steps: 6 });
  await page.mouse.up();
  expect(valuesIn(await text(page), 'Opacity')).toEqual([80, 75, 80]);
  // Another drag is another step.
  await page.mouse.move(box.x + 30, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 20, y, { steps: 6 });
  await page.mouse.up();
  expect(valuesIn(await text(page), 'Opacity')).toEqual([70, 65, 70]);
  await undo(page);
  await expect.poll(async () => valuesIn(await text(page), 'Opacity')).toEqual([80, 75, 80]);
  await undo(page);
  await expect.poll(() => text(page)).toBe(before);
});

test('a mixed switch says so and is set for all', async ({ page }) => {
  await open(page, fixture);
  await selectTexts(page);
  await panel(page).getByRole('switch', { name: 'Visible, mixed' }).press('Space');
  const visible = panel(page).getByRole('switch', { name: 'Visible', exact: true });
  await expect(visible).toBeChecked();
  expect(valuesIn(await text(page), 'Visible')).toEqual([true, true, true]);

  const weight = panel(page).getByRole('combobox', { name: 'Weight' });
  await weight.selectOption('Bold');
  expect(valuesIn(await text(page), 'FontWeight')).toEqual(['Bold', 'Bold', 'Bold']);
});

test('a text and a rectangle share what means the same', async ({ page }) => {
  await open(page, fixture);
  await select(page, ['TextItem', 'first'], ['RectangleItem', 'box']);
  await expect(panel(page).getByLabel('Types')).toHaveText('Text (1), Rectangle (1)');
  await expect(field(page, 'Background')).toBeVisible();
  await expect(field(page, 'Text colour')).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Border' }).click();
  await field(page, 'Border width').fill('4');
  await field(page, 'Border width').press('Enter');
  await expect(field(page, 'Border width')).toHaveValue('4');
  await picture(page, 'text-and-rectangle');
  const sides = { BorderTop: 4, BorderRight: 4, BorderBottom: 4, BorderLeft: 4 };
  expect(valuesIn(await text(page), 'BorderStyle', ['first', 'box'])).toEqual([sides, sides]);
});

test('a formula on one of the items holds the setting in live mode', async ({ page }) => {
  await open(page, fixture);
  await select(page, ['TextItem', 'speed'], ['TextItem', 'first'], ['TextItem', 'second']);
  await expect(panel(page).getByRole('group', { name: 'Left', exact: true })).toContainText(
    'Set by a formula on 1 of 3 items.',
  );
  await expect(field(page, 'Left')).toHaveCount(0);
  await expect(field(page, 'Top')).toBeVisible();
  await picture(page, 'formula-live');

  await page
    .getByRole('radiogroup', { name: 'Canvas mode' })
    .getByText('Static', { exact: true })
    .click();
  await expect(panel(page)).toContainText('1 of 3 items has a formula, shown in live mode.');
  await picture(page, 'formula-static');
  await field(page, 'Left').fill('300');
  await field(page, 'Left').press('Enter');
  await expect(field(page, 'Left')).toHaveValue('300');
  const after = await text(page);
  expect(valuesIn(after, 'Left', ['speed', 'first', 'second'])).toEqual([300, 300, 300]);
  expect(itemIn(after, 'speed')['Bindings']).toEqual(itemIn(original, 'speed')['Bindings']);
});

test('what is typed for one selection never reaches another', async ({ page }) => {
  await open(page, fixture);
  await selectTexts(page);
  await field(page, 'Width').fill('111');
  // The click leaves the field first, which writes to the items it was typed for.
  await treeItem(page, 'RectangleItem', 'box').click({ modifiers: ['ControlOrMeta'] });
  await expect(panel(page)).toContainText('4 items selected');
  await expect(field(page, 'Width')).toHaveAttribute('placeholder', 'Mixed');
  const after = await text(page);
  expect(valuesIn(after, 'Width')).toEqual([111, 111, 111]);
  expect(itemIn(after, 'box')).toEqual(itemIn(original, 'box'));
});

async function showMore(page: Page) {
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'More', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Items on More' })).toBeVisible();
}

test('two gradients share their direction and stops', async ({ page }) => {
  await open(page, fixture);
  await showMore(page);
  const before = await text(page);
  await select(page, ['GradientItem', 'sky'], ['GradientItem', 'sea']);
  const direction = panel(page).getByRole('combobox', { name: 'Direction' });
  await expect(direction.locator('option:checked')).toHaveText('Mixed');
  await expect(field(page, 'Stop 1 colour')).toHaveAttribute('placeholder', 'Mixed');
  await expect(field(page, 'Stop 2 colour')).toHaveValue('#FFFFFFFF');
  await field(page, 'Stop 1 colour').fill('#FFFF0000');
  await field(page, 'Stop 1 colour').press('Enter');
  await expect(field(page, 'Stop 1 colour')).toHaveValue('#FFFF0000');
  expect(await text(page)).toBe(
    before
      .replace('#FF0000FF","@Offset', '#FFFF0000","@Offset')
      .replace('#FF00FF00","@Offset', '#FFFF0000","@Offset'),
  );
  await undo(page);
  await expect(field(page, 'Stop 1 colour')).toHaveValue('');
  expect(await text(page)).toBe(before);
});

test('two buttons get one action, chosen before its name is typed', async ({ page }) => {
  await open(page, fixture);
  await showMore(page);
  await select(page, ['ButtonItem', 'push'], ['ButtonItem', 'tap']);
  const action = panel(page).getByRole('combobox', { name: 'Action', exact: true });
  await expect(action.locator('option:checked')).toHaveText('Mixed');
  await expect(field(page, 'Action name')).toHaveCount(0);
  await expect(field(page, 'Input name')).toHaveCount(0);
  await action.selectOption('Controller role');
  await field(page, 'Role name').fill('Boost');
  await field(page, 'Role name').press('Enter');
  await expect(field(page, 'Role name')).toHaveValue('Boost');
  await expect(action.locator('option:checked')).toHaveText('Controller role');
  const after = await text(page);
  const names = ['push', 'tap'];
  expect(valuesIn(after, 'TriggerControlMapperRoleName', names)).toEqual(['Boost', 'Boost']);
  expect(valuesIn(after, 'TriggerAction', names)).toEqual(['None', 'None']);
  expect(valuesIn(after, 'TriggerSimHubInputName', names)).toEqual(['', '']);
});

test('a picture added for two images is one step and one copy', async ({ page }) => {
  await open(page, pictures);
  const djson = () => exported(page, 'ShapeSettings.djson');
  const before = await djson();
  const images = page.getByRole('treeitem', { name: /^ImageItem / });
  await images.nth(0).click();
  await images.nth(1).click({ modifiers: ['ControlOrMeta'] });
  await expect(panel(page)).toContainText('2 items selected');
  await panel(page)
    .getByLabel('Add a file to image')
    .setInputFiles({
      name: 'fresh.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png(80, 40)),
    });
  await expect(panel(page).getByRole('combobox', { name: 'Image' })).toHaveValue('fresh');
  const after = await djson();
  // Its descriptor and the two items that show it.
  expect(after.match(/"fresh"/g)).toHaveLength(3);
  await undo(page);
  await expect(panel(page).getByRole('combobox', { name: 'Image' })).not.toHaveValue('fresh');
  expect(await djson()).toBe(before);
});
