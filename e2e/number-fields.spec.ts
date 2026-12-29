import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, itemIn, open } from './canvas';
import { fileRow, treeItem } from './editor';

// Properties: an 800 × 480 screen with the grey rectangle "box" at 500,300 (100 × 100), the texts
// "title" and "speed". Several: the texts "first", "second" (Opacity 95) and "third"; its screen
// "More" has two buttons. ScreenSettings: the screens "Race" and others.
const folder = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const properties = folder('Properties');
const several = folder('Several');
const screens = folder('ScreenSettings');

expectNoConsoleErrors();
// Each test exports several times.
test.slow();

const panel = (page: Page) => page.getByLabel(/^Inspected items?$/);
const number = (page: Page, name: string) =>
  panel(page).getByRole('textbox', { name, exact: true });
const slider = (page: Page, name: string) => panel(page).getByRole('slider', { name, exact: true });
const box = async (page: Page) => itemIn(await exported(page, 'Properties.djson'), 'box');

/** The canvas colour at a point of the 800 × 480 screen, as `r,g,b`; `none` before the first draw. */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(${String(x)} * ratio), Math.round(${String(y)} * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);
const GREY = '128,128,128';

/** The fields keep the undo keys to themselves. */
async function undo(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('ControlOrMeta+z');
}

/** Saves a picture of the editor for the pull request, when a folder for it is given. */
async function picture(page: Page, name: string) {
  const to = process.env['SCREENSHOTS'];
  if (to !== undefined) await page.screenshot({ path: `${to}/${name}.png` });
}

async function openBox(page: Page) {
  await open(page, properties);
  await expect.poll(() => colourAt(page, 510, 310)).toBe(GREY);
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(number(page, 'Left')).toHaveValue('500');
}

/** Two presses, the second before the page has drawn the first. */
const twice = (page: Page, key: 'ArrowUp' | 'ArrowDown') =>
  page.evaluate(`
    for (let press = 0; press < 2; press++) {
      const init = { key: '${key}', code: '${key}', bubbles: true, cancelable: true };
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', init));
    }
  `);

test('Up, Down and Shift + Up in Left move the item, one visit is one step, and Esc takes it back', async ({
  page,
}) => {
  await openBox(page);
  const original = await exported(page, 'Properties.djson');
  const left = number(page, 'Left');

  await left.press('ArrowUp');
  await expect(left).toHaveValue('501');
  // On the canvas at once, while the field is still entered.
  await expect.poll(() => colourAt(page, 500.5, 350)).not.toBe(GREY);
  await expect(left).toBeFocused();
  await left.press('ArrowDown');
  await expect(left).toHaveValue('500');
  await expect.poll(() => colourAt(page, 500.5, 350)).toBe(GREY);
  await left.press('Shift+ArrowUp');
  await expect(left).toHaveValue('510');
  await expect.poll(() => colourAt(page, 505, 350)).toBe('0,0,0');
  await expect.poll(() => colourAt(page, 605, 350)).toBe(GREY);
  await left.press('Shift+ArrowDown');
  await expect(left).toHaveValue('500');
  await left.press('Shift+ArrowUp');
  await twice(page, 'ArrowUp');
  await expect(left).toHaveValue('512');
  // With Alt, Ctrl or Cmd they are the browser's.
  for (const key of ['Alt+ArrowUp', 'Control+ArrowUp', 'Meta+ArrowUp']) await left.press(key);
  await expect(left).toHaveValue('512');
  await picture(page, 'stepped-left');
  // The arrows are the field's own, not the canvas's too.
  expect(await box(page)).toMatchObject({ Left: 512, Top: 300 });
  await undo(page);
  await expect(left).toHaveValue('500');
  expect(await exported(page, 'Properties.djson')).toBe(original);

  await left.press('ArrowUp');
  await left.press('ArrowUp');
  await expect(left).toHaveValue('502');
  await left.press('Escape');
  await expect(left).toHaveValue('500');
  await expect.poll(() => colourAt(page, 500.5, 350)).toBe(GREY);
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveAttribute('aria-selected', 'true');
  expect(await exported(page, 'Properties.djson')).toBe(original);
});

test('the arrows step from a sum not yet accepted, and leave other text alone', async ({
  page,
}) => {
  await openBox(page);
  const left = number(page, 'Left');

  await left.fill('100+20');
  await left.press('ArrowUp');
  await expect(left).toHaveValue('121');
  await left.fill('100+20');
  await left.press('Enter');
  await expect(left).toHaveValue('120');
  await left.fill('200');
  await twice(page, 'ArrowDown');
  await expect(left).toHaveValue('198');
  await left.fill('12+');
  await left.press('ArrowUp');
  await expect(left).toHaveValue('12+');
  await left.press('Tab');
  await expect(left).toHaveValue('198');

  await left.fill('10.5');
  await left.press('ArrowUp');
  await expect(left).toHaveValue('11.5');
  await left.fill('0.1+0.2');
  await left.press('ArrowUp');
  await expect(left).toHaveValue('1.3');
  // Sizes are not negative.
  const width = number(page, 'Width');
  await width.fill('5');
  await width.press('Shift+ArrowDown');
  await expect(width).toHaveValue('0');
  expect(await box(page)).toMatchObject({ Left: 1.3, Width: 0 });

  // Unset without a box in the file, a border width steps from its default, and not below it.
  await panel(page)
    .getByRole('button', { name: /^Border/ })
    .click();
  const border = number(page, 'Border width');
  await expect(border).toHaveValue('0');
  await border.press('ArrowDown');
  await expect(border).toHaveValue('0');
  await border.press('ArrowUp');
  await expect(border).toHaveValue('1');

  // A text field's arrows do nothing new.
  const name = number(page, 'Name');
  await name.press('ArrowUp');
  await expect(name).toHaveValue('box');
});

test('two items keep their distance, and take a sum with +', async ({ page }) => {
  await open(page, several);
  const lefts = async () => {
    const text = await exported(page, 'Several.djson');
    return ['first', 'second'].map((name) => itemIn(text, name)['Left']);
  };
  const original = await exported(page, 'Several.djson');
  for (const [index, name] of ['first', 'second'].entries()) {
    const row = treeItem(page, 'TextItem', name);
    await row.click(index === 0 ? {} : { modifiers: ['ControlOrMeta'] });
    await expect(row).toHaveAttribute('aria-selected', 'true');
  }
  const left = number(page, 'Left');
  await expect(left).toHaveAttribute('placeholder', 'Mixed');
  await left.press('ArrowUp');
  await left.press('Shift+ArrowUp');
  await twice(page, 'ArrowUp');
  await left.press('ArrowDown');
  expect(await lefts()).toEqual([32, 72]);
  await undo(page);
  await expect.poll(lefts).toEqual([20, 60]);
  expect(await exported(page, 'Several.djson')).toBe(original);
  await left.press('ArrowUp');
  await left.press('Escape');
  expect(await exported(page, 'Several.djson')).toBe(original);

  await left.fill('+10');
  await left.press('Enter');
  expect(await lefts()).toEqual([30, 70]);
  await left.fill('+10');
  await left.press('ArrowUp');
  expect(await lefts()).toEqual([41, 81]);
  await picture(page, 'two-items');
});

test('the arrows work on the dashboard’s size, one visit being one step', async ({ page }) => {
  await open(page, properties);
  await fileRow(page, 'Properties').click();
  const settings = page.getByRole('region', { name: 'Dashboard settings' });
  const width = settings.getByRole('textbox', { name: 'Width', exact: true });
  const djson = () => exported(page, 'Properties.djson');
  const original = await djson();
  await width.press('Shift+ArrowUp');
  await twice(page, 'ArrowUp');
  await expect(width).toHaveValue('812');
  expect(await djson()).toContain('"BaseWidth":812');
  await undo(page);
  await expect(width).toHaveValue('800');
  expect(await djson()).toBe(original);
  await width.press('ArrowDown');
  await expect(width).toHaveValue('799');
  await width.press('Escape');
  await expect(width).toHaveValue('800');
  expect(await djson()).toBe(original);
  await width.fill('8192');
  await width.press('ArrowUp');
  await expect(width).toHaveValue('8192');
  await width.fill('1');
  await width.press('ArrowDown');
  await expect(width).toHaveValue('1');
});

test('the arrows work on a screen’s update rate, one visit being one step', async ({ page }) => {
  await open(page, screens);
  const djson = () => exported(page, 'ScreenSettings.djson');
  const original = await djson();
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'Race', exact: true })
    .click();
  const settings = page.getByRole('region', { name: 'Screen settings' });
  const skipped = settings.getByRole('textbox', { name: 'Skipped frames', exact: true });
  await expect(skipped).toHaveValue('0');
  await skipped.press('ArrowDown');
  await skipped.press('ArrowUp');
  await twice(page, 'ArrowUp');
  await expect(skipped).toHaveValue('3');
  expect(await djson()).toContain('"RenderingSkip":3');
  await undo(page);
  await expect(skipped).toHaveValue('0');
  expect(await djson()).toBe(original);
  await skipped.fill('2+3');
  await skipped.press('ArrowUp');
  await expect(skipped).toHaveValue('6');
  await skipped.press('Escape');
  await expect(skipped).toHaveValue('0');
  expect(await djson()).toBe(original);
});

test('dragging the opacity slider fades the item live and is one undo step', async ({ page }) => {
  await openBox(page);
  const original = await exported(page, 'Properties.djson');
  const thumb = slider(page, 'Opacity slider');
  const value = number(page, 'Opacity');
  await thumb.scrollIntoViewIfNeeded();
  const from = await thumb.boundingBox();
  if (from === null) throw new Error('No slider');
  const y = from.y + from.height / 2;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 20, y, { steps: 4 });
  // Faded before the pointer is let go.
  await expect(value).not.toHaveValue('100');
  await expect.poll(() => colourAt(page, 550, 350)).not.toBe(GREY);
  const first = Number(await value.inputValue());
  await page.mouse.move(x - 40, y, { steps: 4 });
  await expect.poll(async () => Number(await value.inputValue())).toBeLessThan(first);
  await page.mouse.up();
  await picture(page, 'opacity-slider');
  const faded = Number(await value.inputValue());

  // Another drag is another step, also with the focus still on the slider: nothing comes between.
  const to = await thumb.boundingBox();
  if (to === null) throw new Error('No slider');
  await page.mouse.move(to.x + to.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(to.x - 30, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await value.inputValue())).toBeLessThan(faded);
  await undo(page);
  await expect(value).toHaveValue(String(faded));
  expect((await box(page))['Opacity']).toBe(faded);
  await undo(page);
  await expect(value).toHaveValue('100');
  await expect.poll(() => colourAt(page, 550, 350)).toBe(GREY);
  expect(await exported(page, 'Properties.djson')).toBe(original);

  // The keys of one visit are one step, and each press counts before the last one is drawn.
  await thumb.focus();
  await page.evaluate(`
    for (let press = 0; press < 3; press++) {
      const init = { key: 'ArrowLeft', code: 'ArrowLeft', bubbles: true, cancelable: true };
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', init));
    }
  `);
  await expect(value).toHaveValue('97');
  await thumb.press('ArrowLeft');
  await expect(value).toHaveValue('96');
  expect(await box(page)).toMatchObject({ Opacity: 96, Left: 500 });
  // Esc takes back this visit to the slider, not the one before.
  await value.focus();
  await thumb.press('ArrowLeft');
  await thumb.press('ArrowLeft');
  await expect(value).toHaveValue('94');
  await thumb.press('Escape');
  await expect(value).toHaveValue('96');
  await expect(treeItem(page, 'RectangleItem', 'box')).toHaveAttribute('aria-selected', 'true');

  // The number beside it is typed as any other.
  await value.fill('40');
  await value.press('Enter');
  await expect(thumb).toHaveAttribute('aria-valuenow', '40');
});

test('a mixed opacity says so and changes nothing until used', async ({ page }) => {
  await open(page, several);
  const djson = () => exported(page, 'Several.djson');
  const opacities = async () => {
    const text = await djson();
    return ['first', 'second', 'third'].map((name) => itemIn(text, name)['Opacity']);
  };
  const original = await djson();
  for (const [index, name] of ['first', 'second', 'third'].entries()) {
    const row = treeItem(page, 'TextItem', name);
    await row.click(index === 0 ? {} : { modifiers: ['ControlOrMeta'] });
    await expect(row).toHaveAttribute('aria-selected', 'true');
  }
  const value = number(page, 'Opacity');
  await expect(value).toHaveAttribute('placeholder', 'Mixed');
  const thumb = slider(page, 'Opacity slider, mixed');
  await thumb.scrollIntoViewIfNeeded();
  await picture(page, 'mixed-opacity');
  await thumb.focus();
  await thumb.press('Tab');
  expect(await djson()).toBe(original);
  await thumb.press('ArrowLeft');
  await expect(value).toHaveValue('99');
  expect(await opacities()).toEqual([99, 99, 99]);
  await undo(page);
  await expect(value).toHaveValue('');
  expect(await djson()).toBe(original);
});

test('a button’s two opacities have sliders', async ({ page }) => {
  await open(page, several);
  await page
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'More', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Items on More' })).toBeVisible();
  await treeItem(page, 'ButtonItem', 'push').click();
  for (const name of ['Pressed opacity', 'Disabled opacity']) {
    const value = number(page, name);
    await slider(page, `${name} slider`).press('Home');
    await expect(value).toHaveValue('0');
    await slider(page, `${name} slider`).press('ArrowRight');
    await expect(value).toHaveValue('1');
  }
  await picture(page, 'button-opacities');
  const text = await exported(page, 'Several.djson');
  expect(itemIn(text, 'push')).toMatchObject({ PressedOpacity: 1, DisabledOpacity: 1 });
});
