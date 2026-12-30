import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems, openTestValues, saved } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/TestValues', import.meta.url));

// The fixture is 800 × 480: two texts bound to SpeedKmh (FormatString "0.0" and "0.00") in the top
// row, the gear text below them, and two 160 × 160 boxes at y 280–440: a white one shown by
// LapInvalidated at x 40–200 and a red one shown by GameRawData.FlagShown at x 320–480.

/** A digest of the canvas pixels in a region given in dashboard base pixels. */
const regionDigest = (page: Page, left: number, top: number, width: number, height: number) =>
  page.evaluate(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (canvas === null || canvas.width < 2) return 'not drawn';
    const scale = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      ${String(left)} * scale, ${String(top)} * scale, ${String(width)} * scale, ${String(height)} * scale,
    ).data;
    let hash = 0;
    let ink = 0;
    for (let i = 0; i < data.length; i++) {
      hash = (hash * 31 + data[i]) | 0;
      if (i % 4 === 0 && data[i] > 128) ink++;
    }
    return ink + ':' + hash;
  })()`);

/** The red channel at a point given in dashboard base pixels. */
const redAt = async (page: Page, x: number, y: number) =>
  Number(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return -1;
      const scale = canvas.width / 800;
      return canvas.getContext('2d').getImageData(${String(x)} * scale, ${String(y)} * scale, 1, 1).data[0];
    })()`),
  );

const speedText = (page: Page) => regionDigest(page, 20, 20, 760, 100);
const gearText = (page: Page) => regionDigest(page, 20, 150, 360, 100);

async function openFixture(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  // The first live frame draws the speed and gear texts at their starting values.
  const ink = async (digest: Promise<unknown>) => Number(String(await digest).split(':')[0]);
  await expect.poll(() => ink(speedText(page))).toBeGreaterThan(0);
  await expect.poll(() => ink(gearText(page))).toBeGreaterThan(0);
  await openTestValues(page);
}

const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const row = (page: Page, name: string) => panel(page).getByRole('group', { name, exact: true });

test('lists the inputs the dashboard uses, grouped, at their starting values', async ({ page }) => {
  await openFixture(page);
  await expect(panel(page).getByRole('tab', { name: 'Inputs' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).getByRole('heading')).toHaveText([
    'Game data',
    'Other plugins and raw game data',
  ]);
  const gameData = panel(page).getByRole('region', { name: 'Game data' });
  await expect(gameData.getByRole('group', { name: /^DataCorePlugin\./ })).toHaveCount(3);
  for (const name of ['Gear', 'LapInvalidated', 'SpeedKmh']) {
    await expect(
      gameData.getByRole('group', { name: `DataCorePlugin.GameData.${name}`, exact: true }),
    ).toBeVisible();
  }
  await expect(
    row(page, 'DataCorePlugin.GameData.SpeedKmh').getByRole('textbox', {
      name: 'DataCorePlugin.GameData.SpeedKmh',
    }),
  ).toHaveValue('0');
  await expect(
    row(page, 'DataCorePlugin.GameData.Gear').getByRole('textbox', {
      name: 'DataCorePlugin.GameData.Gear',
    }),
  ).toHaveValue('N');
  await expect(
    row(page, 'DataCorePlugin.GameData.LapInvalidated').getByRole('switch'),
  ).not.toBeChecked();
  // Every listed input has a value, so none of the bindings reads null.
  await openProblems(page);
  await expect(
    page.getByRole('region', { name: 'Formula problems' }).getByRole('heading'),
  ).toHaveText('Formula problems (0)');
});

test('changing a number, a switch and a text changes the canvas', async ({ page }) => {
  await openFixture(page);

  const speedBefore = await speedText(page);
  await row(page, 'DataCorePlugin.GameData.SpeedKmh')
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' })
    .fill('212.5');
  await expect.poll(() => speedText(page)).not.toBe(speedBefore);

  // The slider follows the typed number.
  await expect(row(page, 'DataCorePlugin.GameData.SpeedKmh').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '212.5',
  );

  await expect.poll(() => redAt(page, 120, 360)).toBe(0);
  await row(page, 'DataCorePlugin.GameData.LapInvalidated').getByRole('switch').check();
  await expect.poll(() => redAt(page, 120, 360)).toBe(255);

  const gearBefore = await gearText(page);
  await row(page, 'DataCorePlugin.GameData.Gear')
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.Gear' })
    .fill('R');
  await expect.poll(() => gearText(page)).not.toBe(gearBefore);
});

test('an input of unknown type is listed and its type can be switched', async ({ page }) => {
  await openFixture(page);
  const flag = row(page, 'GameRawData.FlagShown');
  await expect(
    panel(page).getByRole('region', { name: 'Other plugins and raw game data' }),
  ).toContainText('GameRawData.FlagShown');

  const type = flag.getByRole('combobox', { name: 'Type of GameRawData.FlagShown' });
  await expect(type).toHaveValue('number');
  await expect(flag.getByRole('textbox', { name: 'GameRawData.FlagShown' })).toHaveValue('0');

  await type.selectOption('boolean');
  await expect(flag.getByRole('switch')).not.toBeChecked();
  await expect.poll(() => redAt(page, 400, 360)).toBe(0);
  await flag.getByRole('switch').check();
  await expect.poll(() => redAt(page, 400, 360)).toBe(0xd4);

  await type.selectOption('text');
  await expect(flag.getByRole('textbox', { name: 'GameRawData.FlagShown' })).toHaveValue('');
});

test('reset restores the starting value, one input or all', async ({ page }) => {
  await openFixture(page);
  const speedStart = await speedText(page);
  const speed = row(page, 'DataCorePlugin.GameData.SpeedKmh');
  const speedField = speed.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });

  await speedField.fill('99');
  await expect.poll(() => speedText(page)).not.toBe(speedStart);
  await speed.getByRole('button', { name: 'Reset DataCorePlugin.GameData.SpeedKmh' }).click();
  await expect(speedField).toHaveValue('0');
  await expect.poll(() => speedText(page)).toBe(speedStart);

  const flag = row(page, 'GameRawData.FlagShown');
  await flag.getByRole('combobox').selectOption('boolean');
  await speedField.fill('42');
  await expect.poll(() => speedText(page)).not.toBe(speedStart);
  await panel(page).getByRole('button', { name: 'Reset all' }).click();
  await expect(speedField).toHaveValue('0');
  await expect(flag.getByRole('combobox')).toHaveValue('number');
  await expect.poll(() => speedText(page)).toBe(speedStart);
});

test('a duration is typed as m:ss.fff', async ({ page }) => {
  await openFixture(page);
  // No fixture input is a duration: switch the unknown one to see the field.
  const flag = row(page, 'GameRawData.FlagShown');
  await flag.getByRole('combobox').selectOption('duration');
  const field = flag.getByRole('textbox', { name: 'GameRawData.FlagShown' });
  await expect(field).toHaveValue('0:00.000');
  await field.fill('1:2');
  await expect(flag).toContainText('Use m:ss.fff');
  await field.fill('1:23.456');
  await expect(flag).not.toContainText('Use m:ss.fff');
  await flag.getByRole('button', { name: 'Reset GameRawData.FlagShown' }).click();
  await expect(flag.getByRole('combobox')).toHaveValue('number');
});

async function openControls(page: Page) {
  await page.goto('/');
  await page
    .getByLabel('Open a dashboard folder')
    .setInputFiles(fileURLToPath(new URL('./fixtures/Controls', import.meta.url)));
  await openTestValues(page);
}

/** The value of a variable in the Variables tab, as a formula reads it. */
const variableValue = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Variables of Controls.djson' })
    .getByRole('button', { name: new RegExp(`${name}\\b`) })
    .getByTestId('variable-value');

async function expectVariable(page: Page, name: string, value: string) {
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(variableValue(page, name)).toHaveText(value);
  await openTestValues(page);
}

test('a 0/1 input is a switch that gives formulas the numbers 1 and 0', async ({ page }) => {
  await openControls(page);
  const abs = row(page, 'DataCorePlugin.GameData.ABSActive');
  await expect(abs.getByRole('slider')).toHaveCount(0);
  await expect(abs.getByRole('textbox')).toHaveCount(0);
  await expectVariable(page, 'Abs', '0');
  await abs.getByRole('switch').check();
  await expectVariable(page, 'Abs', '1');
  await expect(abs).toContainText('On');
  await abs.getByRole('switch').uncheck();
  await expectVariable(page, 'Abs', '0');
});

test('a saved value a switch cannot show is kept until the switch is used', async ({ page }) => {
  await openControls(page);
  const abs = () => row(page, 'DataCorePlugin.GameData.ABSActive');
  await abs().getByRole('switch').check();
  await saved(page);
  // As saved when the input still had a slider.
  await page.evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('simhub-dash-editor');
    open.onsuccess = () => {
      const transaction = open.result.transaction('dashboard', 'readwrite');
      const store = transaction.objectStore('dashboard');
      const read = store.get('open');
      read.onsuccess = () => {
        const record = read.result;
        record.testState.setValues.set('DataCorePlugin.GameData.ABSActive', { type: 'number', value: 57 });
        store.put(record, 'open');
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };
  })`);
  await page.reload();
  await openTestValues(page);

  await expect(abs()).toContainText('57 (not 0 or 1)');
  await expect(abs().getByRole('switch')).not.toBeChecked();
  await expectVariable(page, 'Abs', '57');
  await abs().getByRole('switch').check();
  await expectVariable(page, 'Abs', '1');
});

test('a brake temperature slider reaches several hundred degrees', async ({ page }) => {
  await openControls(page);
  const brake = row(page, 'DataCorePlugin.GameData.BrakeTemperatureFrontLeft');
  const slider = brake.getByRole('slider');
  const box = await brake.locator('.mantine-Slider-root').boundingBox();
  if (box === null) throw new Error('No slider');
  // Half way along the track.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect
    .poll(async () => Number(await slider.getAttribute('aria-valuenow')))
    .toBeGreaterThan(500);
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect
    .poll(async () => Number(await variableValue(page, 'Brake').textContent()))
    .toBeGreaterThan(500);
  await openTestValues(page);
  await slider.press('End');
  await expectVariable(page, 'Brake', '1200');

  // A typed value outside the slider's range is kept.
  await brake.getByRole('textbox').fill('1500');
  await expectVariable(page, 'Brake', '1500');
  await expect(slider).toHaveAttribute('aria-valuemax', '1500');
});

test('a number without a sensible range has a field and no slider', async ({ page }) => {
  await openFixture(page);
  const flag = row(page, 'GameRawData.FlagShown');
  await expect(flag.getByRole('textbox', { name: 'GameRawData.FlagShown' })).toBeVisible();
  await expect(flag.getByRole('slider')).toHaveCount(0);
});
