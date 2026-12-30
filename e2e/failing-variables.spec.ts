import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { fileName, openTestValues } from './editor';

// Variables Speed (computes), Pressed (a hardware call without a test value), Startup (computed
// once, a syntax error) and one with a long name and an unknown function. The widget "gauge" has a
// failing Speed of its own.
const fixture = fileURLToPath(new URL('./fixtures/FailingVariables', import.meta.url));

const LONG = 'AVeryLongVariableNameThatHasNoPlaceToBreakInANarrowPanel';
const NO_VALUE = 'formula error: no test value for getcontrollerbuttonstate("Wheel", 3)';

const list = (page: Page) => page.getByRole('region', { name: 'Dashboard variables' });
const row = (page: Page, name: string) =>
  list(page).getByRole('button', { name: new RegExp(`^${name}( |$)`) });
const mark = (page: Page, name: string) => row(page, name).getByTestId('variable-problem');
const value = (page: Page, name: string) => row(page, name).getByTestId('variable-value');
const marks = (page: Page) => list(page).getByTestId('variable-problem');
const settings = (page: Page) => page.getByRole('region', { name: 'Variable settings' });
const height = async (page: Page, name: string) => (await row(page, name).boundingBox())?.height;

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.locator('input[webkitdirectory]').setInputFiles(fixture);
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(value(page, 'Speed')).toHaveText('12');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function setButtonValue(page: Page) {
  await openTestValues(page);
  await page.getByRole('tab', { name: 'Other' }).click();
  await page
    .getByRole('region', { name: 'Hardware values' })
    .getByRole('group', { name: "getcontrollerbuttonstate('Wheel', 3)" })
    .getByRole('combobox')
    .selectOption('boolean');
}

test('marks the failing variables with the reason, until they compute', async ({ page }) => {
  await expect(marks(page)).toHaveCount(3);
  await expect(mark(page, 'Speed')).toHaveCount(0);
  await expect(row(page, 'Speed')).toHaveAccessibleDescription('');
  await expect(mark(page, 'Pressed')).toHaveAttribute('title', NO_VALUE);
  await expect(row(page, 'Pressed')).toHaveAccessibleDescription(`Problem: ${NO_VALUE}`);
  // Computed once, so it failed on the first frame only, and stays failed.
  await expect(row(page, 'Startup')).toHaveAccessibleDescription(/^Problem: syntax error: /);
  await expect(row(page, LONG)).toHaveAccessibleDescription(/nosuchfunction/);

  // The settings give the same reason.
  await row(page, 'Pressed').click();
  await expect(settings(page)).toContainText(NO_VALUE);

  await setButtonValue(page);
  await expect(mark(page, 'Pressed')).toHaveCount(0);
  await expect(row(page, 'Pressed')).toHaveAccessibleDescription('');
  await expect(value(page, 'Pressed')).toHaveText('false');
  await expect(marks(page)).toHaveCount(2);

  // Failing again, it keeps its value, which stays beside the mark.
  await openTestValues(page);
  await page
    .getByRole('region', { name: 'Hardware values' })
    .getByRole('group', { name: "getcontrollerbuttonstate('Wheel', 3)" })
    .getByRole('combobox')
    .selectOption('');
  await expect(mark(page, 'Pressed')).toBeVisible();
  await expect(value(page, 'Pressed')).toHaveText('false');
});

test('marks the variables of the shown file only', async ({ page }) => {
  // The widget's Speed fails, and marks nothing on the dashboard's.
  await expect(marks(page)).toHaveCount(3);
  await expect(mark(page, 'Speed')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await fileName(page, 'Gauge').click();
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(row(page, 'Speed')).toHaveAccessibleDescription(/unknownthing/);
  await expect(marks(page)).toHaveCount(1);

  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await fileName(page, 'FailingVariables').click();
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(value(page, 'Speed')).toHaveText('12');
  await expect(marks(page)).toHaveCount(3);
  await expect(mark(page, 'Speed')).toHaveCount(0);
});

test('marks them in static mode too, where they are still computed', async ({ page }) => {
  await page
    .getByRole('radiogroup', { name: 'Canvas mode' })
    .getByText('Static', { exact: true })
    .click();
  await expect(marks(page)).toHaveCount(3);
  await setButtonValue(page);
  await expect(mark(page, 'Pressed')).toHaveCount(0);
  await expect(marks(page)).toHaveCount(2);
});

test('keeps the height of a row, also at the narrowest width', async ({ page }) => {
  const panel = page.getByRole('separator', { name: 'Resize screens and items' });
  for (let step = 0; step < 10; step++) await panel.press('ArrowLeft');
  await expect(panel).toHaveAttribute('aria-valuenow', '200');
  await expect(mark(page, 'Pressed')).toBeVisible();
  const failing = await height(page, 'Pressed');
  expect(failing).toBe(await height(page, 'Speed'));
  const long = await height(page, LONG);
  // The long name wraps and leaves its value whole.
  expect(
    await page.evaluate<boolean>(
      `[...document.querySelectorAll('[data-testid=variable-value]')]
        .every((value) => value.scrollWidth <= value.clientWidth)`,
    ),
  ).toBe(true);

  await setButtonValue(page);
  await expect(value(page, 'Pressed')).toHaveText('false');
  expect(await height(page, 'Pressed')).toBe(failing);
  await test.info().attach('narrowest', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // The same row, computing: a formula that works takes the mark away.
  await row(page, LONG).click();
  await page.getByRole('tab', { name: 'Properties', exact: true }).click();
  const formula = page
    .getByRole('region', { name: 'Formula editor' })
    .getByRole('textbox', { name: 'Formula text' });
  await formula.press('Control+a');
  // An empty formula computes null, the value the failing one kept: only the mark differs.
  await formula.press('Delete');
  await expect(mark(page, LONG)).toHaveCount(0);
  expect(await height(page, LONG)).toBe(long);
});
