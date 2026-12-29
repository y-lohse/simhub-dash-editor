import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { items, status, toggle, treeItem } from './editor';

const endurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);
// The fixtures of formula-editor.spec.ts and variables.spec.ts.
const formulas = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));
const variables = fileURLToPath(new URL('./fixtures/Variables', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const swatches = (page: Page) => editor(page).getByRole('button', { name: /^Pick colour/ });
const swatch = (page: Page, name: string) =>
  editor(page).getByRole('button', { name: `Pick colour ${name}` });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Colour picker' });
const saturation = (page: Page) =>
  picker(page).getByRole('slider', { name: 'Saturation and brightness' });
const list = (page: Page) => page.getByRole('listbox');
const active = (page: Page) =>
  list(page).getByRole('option', { selected: true }).locator('.cm-completionLabel');
const panel = (page: Page) => page.getByLabel('Inspected item');
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const left = (page: Page) => panel(page).getByRole('textbox', { name: 'Left', exact: true });

/** The formula as it is shown, one line per line. */
const text = (page: Page) =>
  formula(page)
    .locator('.cm-line')
    .allTextContents()
    .then((lines) => lines.join('\n'));

/** Undo from outside any field. */
async function undoInApp(page: Page) {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
}

/** Drags in the open picker, from one place of the saturation square to another. */
async function drag(page: Page, fromX: number, fromY: number, toX: number, toY: number) {
  const box = await saturation(page).boundingBox();
  if (box === null) throw new Error('No picker');
  await page.mouse.move(box.x + box.width * fromX, box.y + box.height * fromY);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.move(box.x + box.width * toX, box.y + box.height * toY);
  await page.mouse.up();
}

/** The canvas colour at a dashboard point, as `r,g,b`; `none` before a draw. */
const canvasColour = (page: Page, width: number, x: number, y: number) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / ${String(width)};
    const data = canvas.getContext('2d').getImageData(
      Math.round(${String(x)} * ratio), Math.round(${String(y)} * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

async function exported(page: Page, file: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const warning = page.getByRole('button', { name: 'Export anyway' });
  if (await warning.isVisible()) await warning.click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith(file));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return strFromU8(bytes);
}

async function open(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect(items(page)).toBeVisible();
}

/** Opens the formula of the text "label" as `typed`; without it, as it starts. */
async function labelFormula(page: Page, typed?: string) {
  await open(page, formulas);
  await treeItem(page, 'TextItem', 'label').click();
  await button(page, 'Add formula to background').click();
  await expect(formula(page)).toBeFocused();
  if (typed === undefined) return;
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await page.keyboard.insertText(typed);
  await expect.poll(() => text(page)).toBe(typed);
}

const labelColour = (page: Page) => canvasColour(page, 800, 30, 50);

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('changes one of the colours of the gear background from its formula', async ({ page }) => {
  test.slow();
  await open(page, endurance);
  const gear = treeItem(page, 'GroupItem', 'Gear');
  await toggle(gear);
  await treeItem(page, 'RectangleItem', 'bg').click();
  await button(page, 'Edit formula of background').click();
  await expect(formula(page)).toBeFocused();
  await expect(swatches(page)).toHaveCount(3);
  const before = await text(page);
  const exportedBefore = await exported(page, 'Revision Endurance.djson');
  const gearColour = () => canvasColour(page, 1024, 526, 6);
  await expect.poll(gearColour).toBe('217,217,217');

  await swatch(page, '#d9d9d9, line 7').click();
  await expect(saturation(page)).toBeFocused();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  // The text and the canvas follow while the picker is open.
  await expect.poll(gearColour).not.toBe('217,217,217');
  await expect.poll(() => text(page)).not.toBe(before);
  const picked = /'(#[0-9a-f]{6})'\n\t\)/.exec(await text(page))?.[1] ?? '';
  expect(picked).not.toBe('');
  expect(await text(page)).toBe(before.replace('#d9d9d9', picked));
  await page.keyboard.press('Enter');
  await expect(picker(page)).toBeHidden();
  await expect(formula(page)).toBeFocused();
  // Only that colour is written, with the file's own line breaks.
  expect(await exported(page, 'Revision Endurance.djson')).toBe(
    exportedBefore.replace('#d9d9d9', picked),
  );

  // One step of the text's undo, however often the colour changed.
  await formula(page).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(() => text(page)).toBe(before);
  await expect.poll(gearColour).toBe('217,217,217');
  await page.keyboard.press('Control+y');
  await expect.poll(() => text(page)).toBe(before.replace('#d9d9d9', picked));
});

test('one use of the picker is one step of the app, apart from what was typed', async ({
  page,
}) => {
  await labelFormula(page, "'#FF202060' ");
  const before = await text(page);
  await swatch(page, '#FF202060').click();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).not.toBe(before);
  // Eight digits stay eight.
  await expect.poll(() => text(page)).toMatch(/^'#[0-9A-F]{8}' $/);
  // A click elsewhere closes the picker and keeps the colour.
  await status(page).click({ position: { x: 3, y: 3 } });
  await expect(picker(page)).toBeHidden();
  const picked = await text(page);
  expect(picked).not.toBe(before);
  await undoInApp(page);
  await expect.poll(() => text(page)).toBe(before);
  await expect.poll(() => labelColour(page)).toBe('32,32,96');
});

test('Esc, or going back to the colour there was, leaves no step', async ({ page }) => {
  // The label is moved to Left 100 first.
  const movedColour = () => canvasColour(page, 800, 110, 50);
  await open(page, formulas);
  await treeItem(page, 'TextItem', 'label').click();
  await left(page).fill('100');
  await left(page).press('Enter');
  await button(page, 'Add formula to background').click();
  await expect(formula(page)).toBeFocused();
  await formula(page).press('End');
  await swatch(page, '#FF202060').click();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => movedColour()).not.toBe('32,32,96');
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  await expect(formula(page)).toBeFocused();
  await expect.poll(() => text(page)).toBe("'#FF202060'");
  await expect.poll(() => movedColour()).toBe('32,32,96');
  // Neither the text's undo nor its redo knows of the colour; adding the formula is its own.
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+z');
  await expect.poll(() => text(page)).toBe("'#FF202060'");
  // Closing without a change.
  await swatch(page, '#FF202060').click();
  await swatch(page, '#FF202060').click();
  await expect(picker(page)).toBeHidden();
  // The step before the formula's is still the latest one but that.
  await undoInApp(page);
  await expect(editor(page)).toBeHidden();
  await expect(left(page)).toHaveValue('100');
  await undoInApp(page);
  await expect(left(page)).toHaveValue('20');
});

test('writes nothing once the formula changed or another item is selected', async ({ page }) => {
  await labelFormula(page, "'#FF202060'");
  await swatch(page, '#FF202060').click();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).not.toBe("'#FF202060'");
  const picked = await text(page);
  // The app's undo, from inside the picker.
  await page.keyboard.press('Control+z');
  await expect(picker(page)).toBeHidden();
  await expect.poll(() => text(page)).toBe("'#FF202060'");

  await swatch(page, '#FF202060').click();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).toBe(picked);
  // Delete is the picker's, not the selected item's.
  await page.keyboard.press('Delete');
  await treeItem(page, 'RectangleItem', 'box').click();
  await expect(picker(page)).toBeHidden();
  await expect(editor(page)).toBeHidden();
  const djson = await exported(page, '.djson');
  expect(djson).toContain(picked);
  expect(djson).toContain('"#FF808080"');
  await treeItem(page, 'TextItem', 'label').click();
  await expect(button(page, 'Edit formula of background')).toBeVisible();
});

test('the swatches are reached and used from the keyboard', async ({ page }) => {
  await labelFormula(page, "if(true, '#FF202060', '#000')");
  await expect(swatches(page)).toHaveCount(2);
  // The cursor goes over a swatch with the arrows as if it were not there.
  await formula(page).press('Home');
  for (let i = 0; i < 'if(true, '.length + 1; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.type('x');
  await expect.poll(() => text(page)).toBe("if(true, 'x#FF202060', '#000')");
  await page.keyboard.press('Backspace');
  await expect.poll(() => text(page)).toBe("if(true, '#FF202060', '#000')");
  // A slow page pauses on the "x", which takes the swatch away until the next pause.
  await expect(swatches(page)).toHaveCount(2);

  await page.keyboard.press('Alt+Enter');
  await expect(saturation(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(picker(page)).toBeHidden();
  await expect(formula(page)).toBeFocused();
  await expect.poll(() => text(page)).not.toContain('#FF202060');

  // CodeMirror leaves Tab to the browser after Esc.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(swatches(page).first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(swatch(page, '#000')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(saturation(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(formula(page)).toBeFocused();
  await expect.poll(() => text(page)).toContain("'#000')");
});

test('the swatches follow a colour being typed', async ({ page }) => {
  await labelFormula(page, "''");
  await expect(swatches(page)).toHaveCount(0);
  await formula(page).press('End');
  await formula(page).press('ArrowLeft');
  await page.keyboard.type('#abc');
  await expect(swatch(page, '#abc')).toBeVisible();
  // Five digits are no colour; after a pause the swatch goes.
  await page.keyboard.type('de');
  await expect(swatches(page)).toHaveCount(0);
  await page.keyboard.type('f');
  await expect(swatch(page, '#abcdef')).toBeVisible();
});

test('a name becomes a code only when another colour is picked', async ({ page }) => {
  await labelFormula(page, "'red'");
  await swatch(page, 'red').click();
  await expect.poll(() => text(page)).toBe("'red'");
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).toMatch(/^'#[0-9A-F]{6}'$/);
  await page.keyboard.press('Escape');
  await expect.poll(() => text(page)).toBe("'red'");
});

test('Insert colour… writes a colour in one step, and Esc writes nothing', async ({ page }) => {
  await labelFormula(page, 'if(true, , 1)');
  await formula(page).press('Home');
  for (let i = 0; i < 'if(true, '.length; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+Space');
  await expect(active(page)).toHaveText('Insert colour…');
  await page.keyboard.press('Enter');
  await expect(saturation(page)).toBeFocused();
  await expect(list(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  await expect(formula(page)).toBeFocused();
  await expect.poll(() => text(page)).toBe('if(true, , 1)');

  await page.keyboard.type('col');
  await expect(active(page)).toHaveText('Insert colour…');
  await page.keyboard.press('Tab');
  await expect(saturation(page)).toBeFocused();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).toMatch(/^if\(true, '#[0-9A-F]{6}', 1\)$/);
  await page.keyboard.press('Enter');
  await expect(formula(page)).toBeFocused();
  await expect(swatches(page)).toHaveCount(1);
  await expect.poll(() => labelColour(page)).not.toBe('32,32,96');
  await page.keyboard.press('Control+z');
  await expect.poll(() => text(page)).toBe('if(true, col, 1)');
});

test('a JavaScript formula has no swatches', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('Formulas');
  cpSync(formulas, folder, { recursive: true });
  const file = `${folder}/Formulas.djson`;
  const written = readFileSync(file, 'utf8');
  const coloured = written.replace('return 500;', "return '#336699';");
  expect(coloured).not.toBe(written);
  writeFileSync(file, coloured);
  await open(page, folder);
  await treeItem(page, 'RectangleItem', 'script').click();
  await button(page, 'Edit formula of left').click();
  await expect(formula(page)).toHaveText("return '#336699';");
  await expect(swatches(page)).toHaveCount(0);
});

test('a variable’s formula has swatches too', async ({ page }) => {
  await open(page, variables);
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  const list = page.getByRole('region', { name: 'Dashboard variables' });
  await list.getByRole('button', { name: /^Add a variable to / }).click();
  await formula(page).focus();
  await page.keyboard.insertText("'#336699'");
  await swatch(page, '#336699').click();
  await drag(page, 0.2, 0.2, 0.9, 0.2);
  await expect.poll(() => text(page)).not.toBe("'#336699'");
  await page.keyboard.press('Enter');
  const picked = await text(page);
  expect(await exported(page, 'Variables.djson')).toContain(picked);
  await undoInApp(page);
  await expect.poll(() => text(page)).toBe("'#336699'");
});
