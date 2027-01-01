import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { openProblems, openTestValues, toggle, treeItem } from './editor';

const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

expectNoConsoleErrors();

test('the page does not scroll at the supported window sizes, the panels do', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
  await expect(page.getByRole('img', { name: 'Screen preview' })).toBeVisible();
  await openTestValues(page);
  await openProblems(page);
  for (const name of ['timing tower', 'Gear', 'flags']) {
    await toggle(treeItem(page, '[A-Za-z]+', name));
  }

  const overflow = () =>
    page.evaluate<number[]>(`[
      document.documentElement.scrollHeight - innerHeight,
      document.documentElement.scrollWidth - innerWidth,
    ]`);
  // The last input is below the fold until its panel scrolls, which leaves the page in place.
  const inputs = page
    .getByRole('complementary', { name: 'Properties and test values' })
    .getByRole('textbox');
  const last = inputs.last();
  const title = page.getByRole('banner').getByRole('heading');
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(overflow).toEqual([0, 0]);
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(title).toBeInViewport();
    expect(await page.evaluate<number>('scrollY')).toBe(0);
    // Back to the top for the next size.
    await inputs.first().scrollIntoViewIfNeeded();
  }
});
