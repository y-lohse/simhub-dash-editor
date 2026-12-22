import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const fixture = fileURLToPath(new URL('./fixtures/Inspector', import.meta.url));

// The fixture is 800 × 480 with two texts: "speed" shows [SpeedKmh] * 2, its border colour bound
// to 'Red'; "broken" shows 'lap ' * 2, which fails.

const panel = (page: Page) => page.getByRole('complementary', { name: 'Test values' });
const binding = (page: Page, property: string) =>
  panel(page).getByRole('group', { name: property, exact: true });
const items = (page: Page) => page.getByRole('list', { name: 'Items' });
const brokenProblem = /TextItem "broken" › Text: /;

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await expect(page.getByRole('region', { name: 'Formula problems' })).toContainText(brokenProblem);
}

test('a selected item shows its formulas and their live results', async ({ page }) => {
  await open(page);
  await items(page).getByRole('button', { name: 'TextItem "speed"' }).click();
  await panel(page).getByRole('tab', { name: 'Inspector' }).click();

  const text = binding(page, 'Text');
  await expect(text.getByLabel('Formula')).toHaveText('[SpeedKmh] * 2');
  await expect(text).toContainText('formula');
  await expect(text.getByLabel('Result')).toHaveText('0');
  const border = binding(page, 'BorderStyle.BorderColor');
  await expect(border.getByLabel('Formula')).toHaveText("'Red'");
  await expect(border.getByLabel('Result')).toHaveText('"Red"');
  await expect(border.getByLabel('Value')).toHaveText('"#FFFF0000"');
  await expect(panel(page).getByLabel('Refresh limit')).toHaveText('No refresh limit.');

  await panel(page).getByRole('tab', { name: 'Inputs' }).click();
  await panel(page)
    .getByRole('group', { name: 'DataCorePlugin.GameData.SpeedKmh', exact: true })
    .getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' })
    .fill('60.25');
  await panel(page).getByRole('tab', { name: 'Inspector' }).click();
  await expect(binding(page, 'Text').getByLabel('Result')).toHaveText('120.5');
  await expect(binding(page, 'Text').getByLabel('Value')).toHaveCount(0);
});

test('a broken formula shows its problem', async ({ page }) => {
  await open(page);
  await items(page).getByRole('button', { name: 'TextItem "broken"' }).click();
  await panel(page).getByRole('tab', { name: 'Inspector' }).click();
  const text = binding(page, 'Text');
  await expect(text.getByLabel('Formula')).toHaveText("'lap ' * 2");
  await expect(text.getByLabel('Result')).toHaveCount(0);
  await expect(text).toContainText('formula error');
});

test('clicking a problem opens the inspector on its item', async ({ page }) => {
  await open(page);
  await expect(panel(page).getByRole('tab', { name: 'Inputs' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page
    .getByRole('region', { name: 'Formula problems' })
    .getByRole('button', { name: brokenProblem })
    .click();
  await expect(panel(page).getByRole('tab', { name: 'Inspector' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(items(page).getByRole('button', { name: 'TextItem "broken"' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(panel(page)).toContainText('TextItem "broken"');
  await expect(binding(page, 'Text').getByLabel('Formula')).toHaveText("'lap ' * 2");
});
