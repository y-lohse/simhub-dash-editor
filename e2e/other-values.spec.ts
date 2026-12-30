import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { openProblems, openTestValues } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/OtherValues', import.meta.url));

// The fixture is 800 × 480: one text at the top (20–780 × 20–120) bound to
// getcontrollerbuttonstate('Wheel', 3), and three variables: Doubled = [SpeedKmh] * 2, Wheel4 =
// getcontrollerbuttonstate('Wheel', 4) and ByGear = getcontrollerbuttonstate('Wheel', [Gear]).

/** The bright pixels of the wheel text's region, 0 when nothing is written there. */
const wheelTextInk = async (page: Page) =>
  Number(
    await page.evaluate(`(() => {
      const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
      if (canvas === null || canvas.width < 2) return -1;
      const scale = canvas.width / 800;
      const data = canvas.getContext('2d').getImageData(20 * scale, 20 * scale, 760 * scale, 100 * scale).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 128) ink++;
      return ink;
    })()`),
  );

const panel = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const hardware = (page: Page) => panel(page).getByRole('region', { name: 'Hardware values' });
/** A variable's row in the Variables tab. */
const variable = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Variables of OtherValues.djson' }).getByRole('button', {
    name: new RegExp(`${name}\\b`),
  });
const valueOf = (page: Page, name: string) => variable(page, name).getByTestId('variable-value');

async function openOtherTab(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect.poll(() => wheelTextInk(page)).toBe(0);
  await openTestValues(page);
  await panel(page).getByRole('tab', { name: 'Other' }).click();
}

test('lists each hardware call, those that cannot get a test value with the reason', async ({
  page,
}) => {
  await openOtherTab(page);
  const calls = hardware(page).getByRole('group');
  await expect(calls).toHaveCount(3);
  await expect(calls.nth(0)).toHaveAccessibleName("getcontrollerbuttonstate('Wheel', 3)");
  await expect(calls.nth(1)).toHaveAccessibleName("getcontrollerbuttonstate('Wheel', 4)");
  await expect(calls.nth(2)).toHaveAccessibleName("getcontrollerbuttonstate('Wheel', [Gear])");
  await expect(calls.nth(0).getByRole('combobox')).toHaveValue('');
  await expect(calls.nth(2)).toContainText('Its arguments depend on other values.');
  await expect(calls.nth(2).getByRole('combobox')).toHaveCount(0);
});

test("setting a hardware call's value changes the canvas", async ({ page }) => {
  await openOtherTab(page);
  await openProblems(page);
  const problems = page.getByRole('region', { name: 'Formula problems' });
  const noValue = 'no test value for getcontrollerbuttonstate("Wheel", 3)';
  await expect(problems).toContainText(noValue);
  const wheel3 = hardware(page).getByRole('group', {
    name: "getcontrollerbuttonstate('Wheel', 3)",
  });
  await wheel3.getByRole('combobox').selectOption('boolean');
  await wheel3.getByRole('switch').check({ force: true });
  await expect.poll(() => wheelTextInk(page)).toBeGreaterThan(0);
  await expect(problems).not.toContainText(noValue);
  const inkTrue = await wheelTextInk(page);
  await wheel3.getByRole('switch').uncheck({ force: true });
  await expect.poll(() => wheelTextInk(page)).not.toBe(inkTrue);
  await expect.poll(() => wheelTextInk(page)).toBeGreaterThan(0);
  // Without a test value the call fails again; the text keeps its last value, as in SimHub.
  await wheel3.getByRole('combobox').selectOption('');
  await expect(problems).toContainText(noValue);
});

test('the Test values tab shows no variables', async ({ page }) => {
  await openOtherTab(page);
  const tab = page.getByRole('tabpanel', { name: 'Test values' });
  await expect(hardware(page)).toBeVisible();
  await expect(tab.getByRole('region', { name: 'Variables' })).toHaveCount(0);
  await expect(tab.getByRole('heading')).toHaveText(['Hardware values']);
  await expect(tab).not.toContainText('Doubled');
});

test("a variable's value in the Variables tab follows the test values", async ({ page }) => {
  await openOtherTab(page);
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(valueOf(page, 'Doubled')).toHaveText('0');
  await openTestValues(page);
  await panel(page).getByRole('tab', { name: 'Inputs' }).click();
  await panel(page)
    .getByRole('group', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' })
    .fill('60.25');
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(valueOf(page, 'Doubled')).toHaveText('120.5');

  await expect(valueOf(page, 'Wheel4')).toHaveText('null');
  await openTestValues(page);
  await panel(page).getByRole('tab', { name: 'Other' }).click();
  const field = hardware(page).getByRole('group', {
    name: "getcontrollerbuttonstate('Wheel', 4)",
  });
  await field.getByRole('combobox').selectOption('text');
  await field.getByRole('textbox').fill('pressed');
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(valueOf(page, 'Wheel4')).toHaveText('"pressed"');
});

test('a failing variable shows its problem when selected, until it computes', async ({ page }) => {
  await openOtherTab(page);
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await variable(page, 'Wheel4').click();
  // Only there: the page has the same text elsewhere.
  const settings = page.getByRole('region', { name: 'Variable settings' });
  const problem = settings.getByText('no test value for getcontrollerbuttonstate("Wheel", 4)');
  await expect(problem.first()).toBeVisible();
  await page.getByRole('tab', { name: 'Test values' }).click();
  await panel(page).getByRole('tab', { name: 'Other' }).click();
  await hardware(page)
    .getByRole('group', { name: "getcontrollerbuttonstate('Wheel', 4)" })
    .getByRole('combobox')
    .selectOption('boolean');
  await page.getByRole('tab', { name: 'Variables', exact: true }).click();
  await expect(settings).toBeVisible();
  await expect(problem).toHaveCount(0);
});
