import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { treeItem } from './editor';
import { expectNoConsoleErrors } from './canvas';
import { withoutUserFiles } from './user-files';

// An 800 × 480 screen with the items "title", "speed" and "box"; see properties.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Properties', import.meta.url));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'New dashboard' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Create a new dashboard?' });
const dialogField = (page: Page, name: string) =>
  dialog(page).getByRole('textbox', { name, exact: true });

async function newFromMenu(page: Page) {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'New dashboard…' }).click();
  await expect(dialogField(page, 'Name')).toBeFocused();
}

async function fill(page: Page, name: string, width: string, height: string) {
  await dialogField(page, 'Name').fill(name);
  await dialogField(page, 'Width').fill(width);
  await dialogField(page, 'Height').fill(height);
}

expectNoConsoleErrors();

test('creating over changes that were not exported asks first', async ({ page }) => {
  test.slow();
  await withoutUserFiles(page);
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  // A formula with an error, so that exporting warns.
  await treeItem(page, 'RectangleItem', 'box').click();
  const panel = page.getByLabel('Inspected item');
  await panel.getByRole('button', { name: 'Add formula to background', exact: true }).click();
  const formula = page.getByRole('textbox', { name: /formula/i });
  await formula.pressSequentially('1 +');
  await expect(
    panel.getByRole('button', { name: 'Edit formula of background', exact: true }),
  ).toBeVisible();

  await newFromMenu(page);
  await fill(page, 'Next', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await expect(question(page)).toContainText('creating a new one loses them');
  await question(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(title(page)).toHaveText('Properties');

  await newFromMenu(page);
  await fill(page, 'Next', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await question(page).getByRole('button', { name: 'Export and create' }).click();
  const warning = page.getByRole('dialog', { name: 'Export with formula errors?' });
  await warning.getByRole('button', { name: 'Cancel' }).click();
  await expect(question(page)).toBeVisible();
  await expect(title(page)).toHaveText('Properties');

  const download = page.waitForEvent('download');
  await question(page).getByRole('button', { name: 'Export and create' }).click();
  await warning.getByRole('button', { name: 'Export anyway' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const djson = files['Properties\\Properties.djson'];
  expect(djson && strFromU8(djson)).toContain('1 +"},"Mode":2');
  await expect(title(page)).toHaveText('Next');

  // The new one is not exported yet, even untouched.
  await newFromMenu(page);
  await fill(page, 'Third', '100', '100');
  await dialogField(page, 'Name').press('Enter');
  await question(page).getByRole('button', { name: 'Create without exporting' }).click();
  await expect(title(page)).toHaveText('Third');
});
