import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { at, click, expectNoConsoleErrors, moveTo, open, press } from './canvas';

const fixture = fileURLToPath(new URL('./fixtures/Selection', import.meta.url));

expectNoConsoleErrors();

/** Checks that the canvas outlines exactly these items, and that the list has the same selected. */
async function expectSelected(page: Page, ...paths: string[]) {
  const sorted = [...paths].sort();
  const attributes = (selector: string, name: string) =>
    page.evaluate<string[]>(
      `[...document.querySelectorAll('${selector}')].map((e) => e.getAttribute('${name}')).sort()`,
    );
  await expect
    .poll(() => attributes('[data-testid="selected-outline"]', 'data-path'))
    .toEqual(sorted);
  await expect
    .poll(() =>
      attributes(
        '[role="tree"][aria-label="Items"] [role="treeitem"][aria-selected="true"]',
        'data-value',
      ),
    )
    .toEqual(sorted);
}

test('select by click, double-click inside a group, Shift and a box', async ({ page }) => {
  await open(page, fixture);
  // The dot inside the inner group, after the outer group's 30° turn.
  const dot = await at(page, 544, 183);
  await page.mouse.click(...dot);
  await expectSelected(page, '2');
  await page.mouse.dblclick(...dot);
  await expectSelected(page, '2.1');

  await click(page, 200, 130);
  await expectSelected(page, '1');
  await page.keyboard.down('Shift');
  await click(page, 60, 60);
  await page.keyboard.up('Shift');
  await expectSelected(page, '0', '1');

  await press(page, 20, 20);
  await moveTo(page, 100, 60);
  await expect(page.getByTestId('selection-box')).toBeVisible();
  await expectSelected(page, '0');
  await moveTo(page, 170, 110);
  await page.mouse.up();
  await expect(page.getByTestId('selection-box')).toHaveCount(0);
  await expectSelected(page, '0', '1');
});
