import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openProblems, openTestValues, treeItem } from './editor';

// A layer "back" holding a broken text "broken" and a text "fine", then a text "front".
const fixture = fileURLToPath(new URL('./fixtures/EditorLayout', import.meta.url));

expectNoConsoleErrors();

test('a click on a problem selects its item and shows Properties', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  const right = page.getByRole('complementary', { name: 'Properties and test values' });

  // With the layer folded, and the right panel on Test values and collapsed.
  await openTestValues(page);
  await right.getByRole('button', { name: 'Collapse properties and test values' }).click();
  await openProblems(page);
  await page
    .getByRole('region', { name: 'Formula problems' })
    .getByRole('button', {
      name: /^EditorLayout\.djson › Layout › TextItem "broken" › Text: .+/,
    })
    .click();

  await expect(treeItem(page, 'TextItem', 'broken')).toHaveAttribute('aria-selected', 'true');
  await expect(treeItem(page, 'TextItem', 'broken')).toBeVisible();
  await expect(right.getByRole('tab', { name: 'Properties' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    right.getByLabel('Inspected item').getByRole('textbox', { name: 'Name' }),
  ).toHaveValue('broken');
});
