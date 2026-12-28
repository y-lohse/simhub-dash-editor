import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';

// An 800 × 480 screen: the text "label" without a formula, the rectangle "box", and "script" with a
// JavaScript formula on Left.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const panel = (page: Page) => page.getByLabel('Inspected item');
const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const result = (page: Page) => editor(page).getByLabel('Result', { exact: true });
const value = (page: Page) => editor(page).getByLabel('Value', { exact: true });
const choice = (page: Page) =>
  editor(page).getByRole('radiogroup', { name: 'How the formula gives the colour' });
const asScale = (page: Page) => choice(page).getByRole('radio', { name: 'Colour scale' });
const asColour = (page: Page) =>
  choice(page).getByRole('radio', { name: 'Formula gives a colour' });
const scale = (page: Page) => editor(page).getByRole('group', { name: 'Colour scale' });
const field = (page: Page, name: string) => scale(page).getByRole('textbox', { name, exact: true });
const strip = (page: Page) => scale(page).getByRole('img', { name: /^Colours of the scale/ });
const marker = (page: Page) => scale(page).getByTestId('result-marker');
const temperature = (page: Page) =>
  editor(page).getByRole('textbox', {
    name: 'DataCorePlugin.GameData.TyreTemperatureFrontLeft',
    exact: true,
  });

/** The canvas colour in the middle of "box", as `r,g,b`; `none` before a draw. */
const boxColour = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(550 * ratio), Math.round(350 * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

/** The strip's colour as painted at `share` of its width. */
async function stripColour(page: Page, share: number): Promise<string | undefined> {
  const style = (await strip(page).getAttribute('style')) ?? '';
  // Chromium writes a band as two stops of one colour, each rgb() or rgba().
  const stops = [...style.matchAll(/(rgba?\([^)]*\)) ([\d.]+)%/g)];
  return stops.find(([, , place]) => Number(place) >= share * 100)?.[1];
}

/** Undo from outside any field. */
async function undo(page: Page, keys = 'Control+z') {
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press(keys);
}

async function exported(page: Page): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith('.djson'));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error('No dashboard in the export');
  return strFromU8(bytes);
}

/** The bindings of "box" in the export. */
async function bindings(page: Page): Promise<string> {
  const djson = await exported(page);
  return page.evaluate<string>(
    `JSON.stringify(JSON.parse(${JSON.stringify(djson)}).Screens[0].Items
      .find((item) => item.Name === 'box').Bindings)`,
  );
}

async function enter(page: Page, name: string, typed: string) {
  await field(page, name).fill(typed);
  await field(page, name).press('Enter');
}

async function write(page: Page, text: string) {
  await formula(page).press('Control+a');
  await formula(page).pressSequentially(text);
}

async function open(page: Page, folder = fixture) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect(treeItem(page, 'RectangleItem', 'box')).toBeVisible({ timeout: 15_000 });
}

/** The fixture with `from` replaced, in a folder of its own. */
function changedFixture(testInfo: TestInfo, from: string, to: string): string {
  const djson = readFileSync(`${fixture}/Formulas.djson`, 'utf8');
  expect(djson).toContain(from);
  const folder = testInfo.outputPath('Formulas');
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/Formulas.djson`, djson.replace(from, to));
  return folder;
}

/** The background of "box" reading the front left tyre's temperature, at 85. */
async function temperatureFormula(page: Page) {
  await treeItem(page, 'RectangleItem', 'box').click();
  await panel(page).getByRole('button', { name: 'Add formula to background', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await write(page, '[TyreTemperatureFrontLeft]');
  await temperature(page).fill('85');
  await expect(result(page)).toHaveText('85');
}

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test('a rectangle follows a tyre temperature on three colours, with undo', async ({
  page,
}, testInfo) => {
  test.slow();
  await temperatureFormula(page);
  await expect(asColour(page)).toBeChecked();
  const plain = await bindings(page);

  await choice(page).getByText('Colour scale').click();
  // Valid at once: blue to red over 0 to 100.
  await expect(value(page)).toHaveText('"#FFD90026"');
  await expect.poll(() => boxColour(page)).toBe('217,0,38');
  await expect(editor(page).getByText(/colour scale has|is not a/)).toHaveCount(0);
  await expect(field(page, 'Start colour')).toHaveValue('#FF0000FF');
  await expect(field(page, 'End value')).toHaveValue('100');
  await expect(formula(page)).toHaveText('[TyreTemperatureFrontLeft]');
  const two = await bindings(page);
  expect(two).toBe(
    '{"BackgroundColor":{"Formula":{"Expression":"[TyreTemperatureFrontLeft]"},' +
      '"StartColor":"#FF0000FF","EnableMiddleColor":false,"MiddleColor":"#FF00FF00",' +
      '"MiddleColorValue":50,"EndColor":"#FFFF0000","StartColorValue":0,"EndColorValue":100,' +
      '"Mode":4}}',
  );

  await scale(page).getByRole('button', { name: 'Add middle colour' }).click();
  await expect(field(page, 'Middle value')).toHaveValue('50');
  await enter(page, 'Start value', '50');
  await enter(page, 'End value', '110');
  await enter(page, 'Middle value', '80');
  await expect.poll(() => boxColour(page)).toBe('42,212,0');
  await expect(strip(page)).toHaveAccessibleName(/the result 85 gives #FF2AD400$/);
  // The strip runs from 44 to 116, so 85 is 41 / 72 of the way.
  await expect(marker(page)).toHaveAttribute('style', /left: calc\(56\.94/);
  await testInfo.attach('three colours', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  for (const [typed, colour] of [
    ['50', '0,0,255'],
    ['80', '0,255,0'],
    ['200', '255,0,0'],
  ] as const) {
    await temperature(page).fill(typed);
    await expect(result(page)).toHaveText(typed);
    await expect.poll(() => boxColour(page)).toBe(colour);
  }
  await temperature(page).fill('85');
  await expect.poll(() => boxColour(page)).toBe('42,212,0');
  const three = await bindings(page);

  // Each field is a step.
  await undo(page);
  await expect(field(page, 'Middle value')).toHaveValue('50');
  await undo(page);
  await expect(field(page, 'End value')).toHaveValue('100');
  await expect(field(page, 'Start value')).toHaveValue('50');
  await undo(page);
  await expect(field(page, 'Start value')).toHaveValue('0');
  await undo(page);
  await expect(field(page, 'Middle value')).toHaveCount(0);
  expect(await bindings(page)).toBe(two);
  // And the switch.
  await undo(page);
  await expect(asColour(page)).toBeChecked();
  expect(await bindings(page)).toBe(plain);
  for (let i = 0; i < 5; i++) await undo(page, 'Control+Shift+z');
  await expect(field(page, 'Middle value')).toHaveValue('80');
  expect(await bindings(page)).toBe(three);

  // Back to a formula that gives the colour: only the scale goes, and undo restores it.
  await choice(page).getByText('Formula gives a colour').click();
  await expect(scale(page)).toHaveCount(0);
  await expect(formula(page)).toHaveText('[TyreTemperatureFrontLeft]');
  expect(await bindings(page)).toBe(plain);
  await undo(page);
  await expect(asScale(page)).toBeChecked();
  expect(await bindings(page)).toBe(three);
  await scale(page).getByRole('button', { name: 'Remove middle colour' }).click();
  await expect(field(page, 'Middle value')).toHaveCount(0);
  expect(await bindings(page)).toContain('"EnableMiddleColor":false,"MiddleColor":"#FF00FF00"');
});

test('numbers are written when entered, in any order, and the strip shows the canvas', async ({
  page,
}) => {
  await temperatureFormula(page);
  await choice(page).getByText('Colour scale').click();
  await expect.poll(() => boxColour(page)).toBe('217,0,38');
  const written = await bindings(page);

  await field(page, 'Start value').fill('-');
  await expect(scale(page).getByText('Not a number')).toBeVisible();
  await field(page, 'Start value').press('Enter');
  await field(page, 'End value').focus();
  await expect(field(page, 'Start value')).toHaveValue('0');
  expect(await bindings(page)).toBe(written);

  await enter(page, 'Start value', '-12.5');
  await expect(strip(page)).toHaveAccessibleName(/the result 85 gives #FFDD0022$/);
  expect(await bindings(page)).toContain('"StartColorValue":-12.5');

  // Start above end: blue now stands for the higher number.
  await enter(page, 'Start value', '200');
  await expect.poll(() => boxColour(page)).toBe('255,0,0');
  await expect.poll(() => stripColour(page, 0.02)).toBe('rgb(255, 0, 0)');
  await expect.poll(() => stripColour(page, 0.98)).toBe('rgb(0, 0, 255)');

  // Equal values: the start colour, whatever the result.
  await enter(page, 'Start value', '100');
  await expect.poll(() => boxColour(page)).toBe('0,0,255');

  // A middle outside the values gives no colour, and the last one stays.
  await enter(page, 'Start value', '0');
  await expect.poll(() => boxColour(page)).toBe('217,0,38');
  await scale(page).getByRole('button', { name: 'Add middle colour' }).click();
  await enter(page, 'Middle value', '300');
  await expect(scale(page).getByText('The scale gives no colour.')).toBeVisible();
  await expect(editor(page).getByText(/middle value of the colour scale/)).toBeVisible();
});

test('one use of a picker is one step, and Esc takes it back; alpha shows', async ({ page }) => {
  await temperatureFormula(page);
  await choice(page).getByText('Colour scale').click();
  await expect.poll(() => boxColour(page)).toBe('217,0,38');
  const written = await bindings(page);
  const pick = scale(page).getByRole('button', { name: 'Pick end colour' });
  const opacity = page.getByRole('slider', { name: 'Opacity', exact: true });

  await pick.click();
  await opacity.press('ArrowLeft');
  await opacity.press('ArrowLeft');
  await expect(field(page, 'End colour')).not.toHaveValue('#FFFF0000');
  await opacity.press('Escape');
  await expect(field(page, 'End colour')).toHaveValue('#FFFF0000');
  expect(await bindings(page)).toBe(written);

  await pick.click();
  for (let i = 0; i < 4; i++) await opacity.press('ArrowLeft');
  await expect(field(page, 'End colour')).not.toHaveValue('#FFFF0000');
  await pick.click();
  await expect.poll(() => stripColour(page, 0.99)).toMatch(/^rgba\(255, 0, 0, 0\./);
  await undo(page);
  await expect(field(page, 'End colour')).toHaveValue('#FFFF0000');
  expect(await bindings(page)).toBe(written);
});

test('by keyboard: the choice keeps the focus, the text and its undo', async ({ page }) => {
  await temperatureFormula(page);
  const left = panel(page).getByRole('textbox', { name: 'Left', exact: true });
  await asColour(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(asScale(page)).toBeChecked();
  await expect(scale(page)).toBeVisible();
  await expect(asScale(page)).toBeFocused();
  // The arrows were the choice's, not the selected item's.
  await expect(left).toHaveValue('500');

  // A name in the result of a scale's formula is no colour.
  await write(page, "'Red'");
  await expect(
    editor(page).getByText('"Red" is not a finite number for the colour scale'),
  ).toBeVisible();
  await expect(editor(page).getByRole('button', { name: /^Pick colour/ })).toHaveCount(0);
  await asScale(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(asColour(page)).toBeChecked();
  await expect(editor(page).getByRole('button', { name: 'Pick colour Red' })).toBeVisible();
  await expect(asColour(page)).toBeFocused();

  // The text's own undo is still there.
  await formula(page).press('Control+z');
  await expect(formula(page)).not.toHaveText("'Red'");
});

test('a formula that changes on every frame leaves a field being typed in', async ({ page }) => {
  await temperatureFormula(page);
  await choice(page).getByText('Colour scale').click();
  await write(page, "format([DataCorePlugin.CurrentDateTime], 'fff')");
  await field(page, 'End value').focus();
  await field(page, 'End value').press('Control+a');
  await field(page, 'End value').pressSequentially('12');
  const before = await result(page).textContent();
  await expect(result(page)).not.toHaveText(before ?? '');
  await expect(field(page, 'End value')).toBeFocused();
  await field(page, 'End value').pressSequentially('50');
  await field(page, 'End value').press('Enter');
  await expect(field(page, 'End value')).toHaveValue('1250');
});

test('emptying the text of a new scale keeps the scale', async ({ page }) => {
  await temperatureFormula(page);
  await choice(page).getByText('Colour scale').click();
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await expect(formula(page)).toHaveText('');
  await expect(asScale(page)).toBeChecked();
  expect(await bindings(page)).toContain('"Expression":""');
});

test('offered for colours only, those of a border included', async ({ page }) => {
  await treeItem(page, 'RectangleItem', 'box').click();
  await panel(page)
    .getByRole('button', { name: /formula.*left/i })
    .click();
  await expect(formula(page)).toBeFocused();
  await expect(choice(page)).toHaveCount(0);

  await panel(page).getByRole('button', { name: 'Border', exact: true }).click();
  await panel(page)
    .getByRole('button', { name: 'Add formula to border colour', exact: true })
    .click();
  await expect(formula(page)).toBeFocused();
  await expect(asColour(page)).toBeChecked();
  // No colour written, so no formula yet to read through a scale.
  await expect(asScale(page)).toBeDisabled();
  await formula(page).pressSequentially('85');
  await choice(page).getByText('Colour scale').click();
  await expect(field(page, 'End value')).toHaveValue('100');
  expect(await exported(page)).toMatch(/"BorderStyle":\{"Bindings":\{"BorderColor":\{.*"Mode":4\}/);
});

const SCALE_KEYS =
  '"StartColor": "#FF0000FF", "StartColorValue": 0, "EndColor": "Red", "EndColorValue": 100';

test('a scale of the file is read and left as it is', async ({ page }, testInfo) => {
  const folder = changedFixture(
    testInfo,
    '"BackgroundColor": "#FF808080"',
    '"BackgroundColor": "#FF808080", "Bindings": { "BackgroundColor": { "Formula": ' +
      `{ "Expression": "25" }, ${SCALE_KEYS}, "Mode": 4, "Other": 1 } }`,
  );
  await open(page, folder);
  const before = await exported(page);
  await treeItem(page, 'RectangleItem', 'box').click();
  await panel(page)
    .getByRole('button', { name: 'Edit formula of background', exact: true })
    .click();
  await expect(asScale(page)).toBeChecked();
  await expect(field(page, 'End colour')).toHaveValue('#FFFF0000');
  await expect.poll(() => boxColour(page)).toBe('64,0,191');
  await field(page, 'End colour').focus();
  await field(page, 'End colour').press('Enter');
  await field(page, 'End value').focus();
  await field(page, 'Start value').focus();
  expect(await exported(page)).toBe(before);
});

for (const [kind, interpreter] of [
  ['JavaScript', 1],
  ['unknown', 7],
] as const) {
  test(`a scale on a formula of a ${kind} interpreter is shown and cannot be changed`, async ({
    page,
  }, testInfo) => {
    const folder = changedFixture(
      testInfo,
      '"BackgroundColor": "#FF808080"',
      '"BackgroundColor": "#FF808080", "Bindings": { "BackgroundColor": { "Formula": ' +
        `{ "Expression": "25", "Interpreter": ${String(interpreter)} }, ${SCALE_KEYS}, "Mode": 4 } }`,
    );
    await open(page, folder);
    await treeItem(page, 'RectangleItem', 'box').click();
    await panel(page)
      .getByRole('button', { name: 'Edit formula of background', exact: true })
      .click();
    await expect(asScale(page)).toBeChecked();
    await expect(asScale(page)).toBeDisabled();
    await expect(field(page, 'Start value')).toBeDisabled();
    await expect(field(page, 'Start colour')).toBeDisabled();
    await expect(scale(page).getByRole('button', { name: 'Add middle colour' })).toBeDisabled();
    await expect(scale(page).getByRole('button', { name: 'Pick start colour' })).toBeDisabled();
  });
}

test('a JavaScript formula without a scale is offered none', async ({ page }, testInfo) => {
  const folder = changedFixture(
    testInfo,
    '"BackgroundColor": "#FF808080"',
    '"BackgroundColor": "#FF808080", "Bindings": { "BackgroundColor": { "Formula": ' +
      '{ "Expression": "25", "Interpreter": 1 }, "Mode": 2 } }',
  );
  await open(page, folder);
  await treeItem(page, 'RectangleItem', 'box').click();
  await panel(page)
    .getByRole('button', { name: 'Edit formula of background', exact: true })
    .click();
  await expect(formula(page)).toHaveText('25');
  await expect(choice(page)).toHaveCount(0);
});

test('the fields fit the narrowest editor', async ({ page }, testInfo) => {
  await temperatureFormula(page);
  await choice(page).getByText('Colour scale').click();
  await scale(page).getByRole('button', { name: 'Add middle colour' }).click();
  await page.setViewportSize({ width: 720, height: 800 });
  await expect.poll(async () => (await editor(page).boundingBox())?.width).toBeLessThan(345);
  const area = await editor(page).boundingBox();
  if (area === null) throw new Error('No editor');
  for (const control of [
    asScale(page),
    field(page, 'Middle colour'),
    field(page, 'Middle value'),
    scale(page).getByRole('button', { name: 'Remove middle colour' }),
    strip(page),
  ]) {
    const box = await control.boundingBox();
    if (box === null) throw new Error('No control');
    expect(box.x).toBeGreaterThanOrEqual(area.x);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
  }
  await testInfo.attach('narrow', { body: await page.screenshot(), contentType: 'image/png' });
});
