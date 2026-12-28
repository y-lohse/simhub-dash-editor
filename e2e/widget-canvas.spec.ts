import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, expectNoConsoleErrors, frame, keys, selected } from './canvas';
import { items, openProblems, openTestValues, treeItem } from './editor';

// An 800 × 480 dashboard. Its screen "Race" shows Dial.djson (200 × 100) as "left", passed 1, and in
// the group "box" as "right", passed 2 and naming the file in another case; "outer", passed 2, shows
// the screen "Open" of Outer.djson (300 × 150), which holds Dial.djson as "inner", passed one less;
// "ghost", hidden by its formula, shows Hidden.djson. "Pits" is for the pits. Dial.djson's left half
// is green for 1, blue for 2 and red for its own value, with a yellow "mark" on black at its right
// and a variable counting frames, as the dashboard does and passes to "left"; "count" says how far
// apart the two are. No item shows Spare.djson, cyan with its own value.
const fixture = fileURLToPath(new URL('./fixtures/Widgets', import.meta.url));
const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);

const GREEN = '0,255,0';
const BLUE = '0,0,255';
const YELLOW = '255,255,0';
const CYAN = '0,255,255';
const MAGENTA = '255,0,255';
const BLACK = '0,0,0';

expectNoConsoleErrors();
test.slow();

const path = (page: Page) => page.getByRole('navigation', { name: 'Opened widget' });
const back = (page: Page, name: string) =>
  path(page).getByRole('button', { name, exact: true }).click();
const note = (page: Page) => path(page).getByRole('note');
const nav = (page: Page) => page.getByRole('navigation', { name: 'Screens' });
const screen = (page: Page, name: string) => nav(page).getByRole('button', { name, exact: true });
const auto = (page: Page) => page.getByRole('switch', { name: 'Auto screen choice' });
const zoom = (page: Page) => page.getByLabel('Zoom level');
const panel = (page: Page) => page.getByLabel('Inspected item');
const undo = async (page: Page) => {
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z');
};

async function openFolder(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

/** The colour drawn at a point of a dashboard `width` wide, fitted in the canvas area. */
const colourAt = (page: Page, width: number, x: number, y: number) =>
  page.evaluate<string>(`((canvas) => {
    if (!canvas) return '';
    const scale = canvas.width / ${String(width)};
    const { data } = canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1);
    return Array.from(data).slice(0, 3).join();
  })(document.querySelector('[aria-label="Screen preview"]'))`);
const expectColour = (page: Page, width: number, x: number, y: number, colour: string) =>
  expect.poll(() => colourAt(page, width, x, y)).toBe(colour);

/** Where a point of a dashboard `width` wide is on the page. */
async function at(page: Page, width: number, x: number, y: number): Promise<[number, number]> {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  const scale = box.width / width;
  return [box.x + x * scale, box.y + y * scale];
}
const doubleClick = async (page: Page, width: number, x: number, y: number) => {
  await page.mouse.dblclick(...(await at(page, width, x, y)));
};

/** Opens "left" from the dashboard. */
async function openLeft(page: Page) {
  await expectColour(page, 800, 70, 70, GREEN);
  await doubleClick(page, 800, 70, 70);
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await expect(treeItem(page, 'RectangleItem', 'mark')).toBeVisible();
}

test('Revision Endurance: a text edited in the TC widget changes in all its copies', async ({
  page,
}) => {
  // The texts of the last draw.
  await page.addInitScript(`
    window.drawn = [];
    const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      get() { return width.get.call(this); },
      set(value) {
        if (this.getAttribute('aria-label') === 'Screen preview') window.drawn = [];
        width.set.call(this, value);
      },
    });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.drawn.push(text);
      return fillText.call(this, text, ...rest);
    };
  `);
  const drawn = (page: Page) => page.evaluate<string[]>('window.drawn');
  await openFolder(page, revisionEndurance);
  await openTestValues(page);
  const level = page.getByRole('textbox', { name: /TCLevel/ });
  await level.fill('4');
  await level.press('Enter');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['TC', '4', 'ABS', 'BB']));

  await page.getByRole('tab', { name: 'Properties' }).click();
  // Clicks go through a locked item, which the list opens.
  await page
    .getByRole('list', { name: 'Screens of Setting.djson' })
    .getByRole('button', { name: 'Screen' })
    .click();
  await expect(path(page)).toHaveText(/^Revision Endurance›TC/);
  await back(page, 'Revision Endurance');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['TC', 'ABS', 'BB']));
  await page.getByRole('button', { name: 'Unlock TC', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lock TC', exact: true })).toBeVisible();
  await doubleClick(page, 1024, 250, 120);
  await expect(path(page)).toHaveText(/^Revision Endurance›TC/);
  await expect(note(page)).toHaveText(
    'Setting.djson with the values of “TC” on Main. 3 items use this widget: a change shows in all of them.',
  );
  await expect.poll(() => drawn(page)).toEqual(['4', 'TC']);
  await expect(page.getByRole('group', { name: 'Status' })).toContainText('153 × 242');

  await page
    .getByRole('treeitem', { name: /GroupItem/ })
    .getByTestId('toggle')
    .first()
    .click();
  await treeItem(page, 'TextItem', 'label').click();
  await page.getByRole('button', { name: 'Edit formula of text', exact: true }).click();
  const formula = page.getByRole('textbox', { name: 'Formula text' });
  await expect(formula).toBeFocused();
  await formula.press('Control+End');
  await formula.pressSequentially(" + '!'");
  await expect(
    page.getByRole('region', { name: 'Formula editor' }).getByLabel('Result', { exact: true }),
  ).toHaveText('"TC!"');
  await expect.poll(() => drawn(page)).toEqual(['4', 'TC!']);

  await back(page, 'Revision Endurance');
  await expect(path(page)).toHaveCount(0);
  await expect(treeItem(page, 'WidgetItem', 'TC')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['TC!', 'ABS!', 'BB!']));
  await undo(page);
  await expect.poll(() => drawn(page)).toEqual(expect.arrayContaining(['TC', 'ABS', 'BB']));
});

test('a widget opens with the values of the copy double-clicked, and an edit is one undo step', async ({
  page,
}) => {
  await openFolder(page, fixture);
  // Containers first: into the group, then the widget.
  await expectColour(page, 800, 350, 70, BLUE);
  await doubleClick(page, 800, 350, 70);
  await expect(selected(page)).toHaveAttribute('data-path', '1.0');
  await expect(path(page)).toHaveCount(0);
  await doubleClick(page, 800, 350, 70);
  await expect(path(page)).toHaveText(/^Widgets›right/);
  await expect(note(page)).toContainText('3 items use this widget');
  await expectColour(page, 200, 50, 50, BLUE);
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
  await expect(selected(page)).toHaveAttribute('data-path', '1.0');

  await openLeft(page);
  await expectColour(page, 200, 50, 50, GREEN);
  await treeItem(page, 'RectangleItem', 'mark').click();
  const left = panel(page).getByRole('textbox', { name: 'Left', exact: true });
  await left.fill('130');
  await left.press('Enter');
  await expectColour(page, 200, 123, 50, BLACK);
  await page.evaluate('document.activeElement.blur()');
  // Esc clears the selection first.
  await keys(page, 'Escape');
  await expect(selected(page)).toHaveCount(0);
  await expect(path(page)).toHaveCount(1);
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
  for (const x of [20, 300]) await expectColour(page, 800, x + 123, 70, BLACK);
  await expectColour(page, 800, 20 + 50 + 123, 275, BLACK);
  await undo(page);
  for (const x of [20, 300]) await expectColour(page, 800, x + 123, 70, YELLOW);
  await expectColour(page, 800, 20 + 50 + 123, 275, YELLOW);
});

test('what counts in a widget goes on when it is opened and left', async ({ page }) => {
  await openFolder(page, fixture);
  await openLeft(page);
  await treeItem(page, 'TextItem', 'count').click();
  const result = panel(page).getByRole('group', { name: 'Text', exact: true }).getByLabel('Result');
  // A restart or a second computation in a frame would leave the two counts apart.
  await expect(result).toHaveText('"behind 0"');
  await back(page, 'Widgets');
  await openLeft(page);
  await treeItem(page, 'TextItem', 'count').click();
  await expect(result).toHaveText('"behind 0"');
});

test('a widget in a widget: the path goes back to any level, and the views come back', async ({
  page,
}) => {
  await openFolder(page, fixture);
  await expectColour(page, 800, 120, 275, GREEN);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  const zoomed = await zoom(page).textContent();
  await doubleClick(page, 800, 120, 275);
  await expect(path(page)).toHaveText(/^Widgets›outer/);
  await expect(zoom(page)).not.toHaveText(zoomed ?? '');
  await doubleClick(page, 300, 100, 75);
  await expect(path(page)).toHaveText(/^Widgets›outer›inner/);
  await expect(note(page)).toContainText('Dial.djson with the values of “inner” on Open.');
  await expectColour(page, 200, 50, 50, GREEN);

  await keys(page, 'Escape');
  await expect(path(page)).toHaveText(/^Widgets›outer/);
  await expect(treeItem(page, 'WidgetItem', 'inner')).toHaveAttribute('aria-selected', 'true');
  await doubleClick(page, 300, 100, 75);
  await expect(path(page)).toHaveText(/^Widgets›outer›inner/);
  await back(page, 'Widgets');
  await expect(path(page)).toHaveCount(0);
  await expect(treeItem(page, 'WidgetItem', 'outer')).toHaveAttribute('aria-selected', 'true');
  await expect(zoom(page)).toHaveText(zoomed ?? '');
  await expect(auto(page)).toBeChecked();
});

test('a screen of the widget picked by hand is shown for the same copy, until Auto', async ({
  page,
}) => {
  await openFolder(page, fixture);
  await expectColour(page, 800, 120, 275, GREEN);
  await doubleClick(page, 800, 120, 275);
  await expect(auto(page)).toBeChecked();
  await screen(page, 'Closed').click();
  await expectColour(page, 300, 150, 75, MAGENTA);
  await expect(auto(page)).not.toBeChecked();
  await expect(path(page)).toHaveText(/^Widgets›outer/);
  await expect(nav(page).getByRole('listitem').filter({ hasText: 'Open' })).toContainText('Auto');
  await auto(page).click();
  await expect(screen(page, 'Open')).toHaveAttribute('aria-pressed', 'true');

  // The dashboard goes on with the screen the widget is on, whatever the game does.
  await page.getByRole('group', { name: 'Game state' }).getByText('In pits').click();
  await expect(nav(page).getByRole('listitem').filter({ hasText: 'Pits' })).toContainText('Auto');
  await expect(path(page)).toHaveText(/^Widgets›outer/);
  await back(page, 'Widgets');
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expect(treeItem(page, 'WidgetItem', 'outer')).toHaveAttribute('aria-selected', 'true');
  await expect(auto(page)).not.toBeChecked();
});

test('opened from the list: the first copy, a hidden one, or none', async ({ page }) => {
  await openFolder(page, fixture);
  await screen(page, 'Dial').click();
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await expectColour(page, 200, 50, 50, GREEN);

  await screen(page, 'Secret').click();
  await expect(path(page)).toHaveText(/^Widgets›ghost/);
  await expect(note(page)).toContainText('The dashboard hides it now. One item uses this widget.');
  await expectColour(page, 100, 50, 50, GREEN);

  await screen(page, 'Lonely').click();
  await expect(path(page)).toHaveText(/^Widgets›Spare\.djson/);
  await expect(note(page)).toHaveText(
    'Spare.djson on its own, with the values of its own variables. No item uses this widget.',
  );
  await expectColour(page, 100, 50, 50, CYAN);
  // The screen picked in the list shows its settings, which the first Esc closes.
  await keys(page, 'Escape');
  await expect(page.getByRole('region', { name: 'Screen settings' })).toHaveCount(0);
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
});

test('undo that takes the opened widget away goes back to where it was', async ({ page }) => {
  await openFolder(page, fixture);
  await expectColour(page, 800, 70, 70, GREEN);
  await treeItem(page, 'WidgetItem', 'left').click();
  await keys(page, 'Control+d');
  await expect(items(page).getByRole('treeitem', { selected: true })).toHaveCount(1);
  await expect(selected(page)).toHaveCount(1);
  const copy = await selected(page).getAttribute('data-path');
  await doubleClick(page, 800, 70, 70);
  await expect(path(page)).toHaveCount(1);
  await undo(page);
  await expect(path(page)).toHaveCount(0);
  await expect(screen(page, 'Race')).toHaveAttribute('aria-pressed', 'true');
  await expectColour(page, 800, 70, 70, GREEN);
  expect(copy).not.toBe('0');
});

test('Esc on the opacity slider takes its change back and stays on the item', async ({ page }) => {
  await openFolder(page, fixture);
  await openLeft(page);
  const mark = treeItem(page, 'RectangleItem', 'mark');
  await mark.click();
  const slider = panel(page).getByRole('slider', { name: 'Opacity slider', exact: true });
  const opacity = panel(page).getByRole('textbox', { name: 'Opacity', exact: true });
  await slider.press('ArrowLeft');
  await expect(opacity).toHaveValue('99');
  await slider.press('Escape');
  await expect(opacity).toHaveValue('100');
  await expect(mark).toHaveAttribute('aria-selected', 'true');
  // With the item no longer selected, Esc would leave the widget.
  await slider.press('Escape');
  await expect(mark).toHaveAttribute('aria-selected', 'true');
  await expect(path(page)).toHaveText(/^Widgets›left/);
});

test('adding, grouping and dragging work in a widget, and their Esc stays in it', async ({
  page,
}) => {
  await openFolder(page, fixture);
  await openLeft(page);
  await expectColour(page, 200, 50, 50, GREEN);
  const rectangle = page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: 'Rectangle', exact: true });
  await keys(page, 'r');
  await expect(rectangle).toHaveAttribute('aria-pressed', 'true');
  await keys(page, 'Escape');
  await expect(rectangle).toHaveAttribute('aria-pressed', 'false');
  await expect(path(page)).toHaveCount(1);

  await keys(page, 'r');
  await expect(page.getByTestId('add-layer')).toBeVisible();
  await page.mouse.move(...(await at(page, 200, 5, 5)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 200, 45, 45)), { steps: 4 });
  await page.mouse.up();
  await expect(selected(page)).toHaveAttribute('data-path', '3');
  await keys(page, 'Control+g');
  await expect(items(page).getByRole('treeitem', { name: /^GroupItem/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  const corner = await selected(page).getAttribute('points');
  await page.mouse.move(...(await at(page, 200, 25, 25)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 200, 60, 60)), { steps: 4 });
  await expect(selected(page)).not.toHaveAttribute('points', corner ?? '');
  await keys(page, 'Escape');
  await expect(selected(page)).toHaveAttribute('points', corner ?? '');
  await page.mouse.up();
  await expect(path(page)).toHaveCount(1);

  await back(page, 'Widgets');
  await expect(treeItem(page, 'WidgetItem', 'left')).toHaveAttribute('aria-selected', 'true');
  // The new rectangle covers the corner of each copy.
  for (const x of [20, 300]) {
    await expect
      .poll(() => colourAt(page, 800, x + 25, 45))
      .not.toBe(await colourAt(page, 800, x + 80, 100));
  }
});

test('a formula error in a widget is marked, and its problem leads to it', async ({ page }) => {
  await openFolder(page, fixture);
  await screen(page, 'Secret').click();
  await expectColour(page, 100, 50, 50, GREEN);
  await treeItem(page, 'RectangleItem', 'shade').click();
  await panel(page)
    .getByRole('button', { name: /^Edit formula of/ })
    .click();
  const editor = page.getByRole('region', { name: 'Formula editor' });
  const formula = page.getByRole('textbox', { name: 'Formula text' });
  await expect(formula).toBeFocused();
  await formula.press('Control+a');
  // Known only once computed, with this copy's values.
  await page.keyboard.insertText('1 + [variable.none] * [variable.Value]');
  const mark = formula.locator('.cm-formula-error');
  await expect(mark).toHaveText('[variable.none] * [variable.Value]');
  await editor.getByRole('button', { name: 'Close' }).click();
  await expect(editor).toHaveCount(0);
  await openProblems(page);
  await page
    .getByRole('button', { name: /RectangleItem "shade" › BackgroundColor: formula error/ })
    .click();
  await expect(formula).toBeFocused();
  await expect(mark).toHaveText('[variable.none] * [variable.Value]');
  await expect(path(page)).toHaveCount(1);
});

test('static mode, Preview and the variables are those of the opened widget', async ({ page }) => {
  await openFolder(page, fixture);
  await openLeft(page);
  await page.getByText('Static', { exact: true }).click();
  await expectColour(page, 200, 50, 50, '128,128,128');
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
  await expect(treeItem(page, 'WidgetItem', 'left')).toHaveAttribute('aria-selected', 'true');
  // Between the widgets, once the dashboard is drawn.
  await expectColour(page, 800, 260, 70, BLACK);
  await doubleClick(page, 800, 70, 70);
  await expect(path(page)).toHaveText(/^Widgets›left/);
  await page.getByText('Live', { exact: true }).click();
  await expectColour(page, 200, 50, 50, GREEN);

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(path(page)).toBeHidden();
  await expectColour(page, 200, 50, 50, GREEN);
  await keys(page, 'Escape');
  await expect(path(page)).toBeVisible();

  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  const variable = page
    .getByRole('region', { name: 'Dashboard variables' })
    .getByRole('button', { name: /^Value/ });
  await expect(variable.getByTestId('variable-value')).toHaveText('1');
  await variable.click();
  await expect(page.getByRole('region', { name: 'Variable settings' })).toBeVisible();
  await keys(page, 'Escape');
  await expect(page.getByRole('region', { name: 'Variable settings' })).toHaveCount(0);
  await expect(path(page)).toHaveCount(1);
  await keys(page, 'Escape');
  await expect(path(page)).toHaveCount(0);
});
