import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  items,
  openProblems,
  openTestValues,
  screenRow,
  toggle,
  topLevelItems,
  treeItem,
} from './editor';
import { withoutUserFiles } from './user-files';

// Items in file order: a layer "back" holding a broken text "broken" and a text "fine", then a
// text "front".
const fixture = fileURLToPath(new URL('./fixtures/EditorLayout', import.meta.url));
const switching = fileURLToPath(new URL('./fixtures/ScreenSwitching', import.meta.url));
const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

const right = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const title = (page: Page) => page.getByRole('banner').getByRole('heading');
const speed = (page: Page) =>
  right(page).getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });

async function open(page: Page, path = fixture) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(path);
  await expect(canvas(page)).toBeVisible();
}

test('the tree lists the front item first and selects the right item', async ({ page }) => {
  await open(page);
  // Collapsed containers, the file's last item first.
  await expect(topLevelItems(page)).toHaveText([/front/, /back/]);
  await toggle(treeItem(page, 'Layer', 'back'));
  await expect(items(page).getByRole('treeitem')).toHaveText([/front/, /back/, /fine/, /broken/]);

  const inspected = right(page).getByLabel('Inspected item');
  await topLevelItems(page).first().click();
  await expect(inspected.getByRole('textbox', { name: 'Name' })).toHaveValue('front');
  await treeItem(page, 'Layer', 'back').getByRole('treeitem').first().click();
  await expect(inspected.getByRole('textbox', { name: 'Name' })).toHaveValue('fine');

  // By keyboard: down to the next row and Enter selects it.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(inspected.getByRole('textbox', { name: 'Name' })).toHaveValue('broken');
});

test('selecting acts on the screen the game shows', async ({ page }) => {
  await open(page, switching);
  await openTestValues(page);
  await page
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch')
    .check();
  await expect(screenRow(page, 'Garage')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Properties' }).click();
  const item = treeItem(page, 'RectangleItem', 'Garage box');
  await item.click();
  await expect(item).toHaveAttribute('aria-selected', 'true');
  await expect(right(page).getByLabel('Inspected item')).toBeVisible();
});

test('a problem click reveals and selects its item and shows Properties', async ({ page }) => {
  await open(page);
  await openTestValues(page);
  await right(page).getByRole('button', { name: 'Collapse properties and test values' }).click();
  await openProblems(page);
  await page
    .getByRole('region', { name: 'Formula problems' })
    .getByRole('button', { name: /TextItem "broken" › Text: / })
    .click();
  await expect(treeItem(page, 'TextItem', 'broken')).toHaveAttribute('aria-selected', 'true');
  await expect(treeItem(page, 'TextItem', 'broken')).toBeVisible();
  await expect(right(page).getByRole('tab', { name: 'Properties' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    right(page).getByLabel('Inspected item').getByRole('textbox', { name: 'Name' }),
  ).toHaveValue('broken');
});

test('the File menu opens a file or a folder', async ({ page }) => {
  await withoutUserFiles(page);
  await open(page);
  for (const [name, path, shown] of [
    ['Open .simhubdash…', revisionEndurance, 'Revision Endurance'],
    ['Open folder…', switching, 'ScreenSwitching'],
  ] as const) {
    await page.getByRole('button', { name: 'File' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name }).click();
    await (await chooser).setFiles(path);
    await expect(title(page)).toHaveText(shown);
  }
});

test('a drop replaces the open dashboard, unless it cannot be opened', async ({ page }) => {
  await open(page);
  await openTestValues(page);
  await speed(page).fill('42');

  const window = page.getByRole('banner');
  await window.drop({
    files: {
      name: 'broken.simhubdash',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('not a zip'),
    },
  });
  await expect(page.getByRole('alert')).toContainText('not a valid .simhubdash package');
  await expect(title(page)).toHaveText('EditorLayout');
  await expect(speed(page)).toHaveValue('42');

  await window.drop({
    files: {
      name: 'Revision Endurance.simhubdash',
      mimeType: 'application/octet-stream',
      buffer: readFileSync(revisionEndurance),
    },
  });
  await expect(title(page)).toHaveText('Revision Endurance');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test(`the page does not scroll at ${String(viewport.width)} × ${String(viewport.height)}; panels do`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByLabel('Open a .simhubdash file').setInputFiles(revisionEndurance);
    await expect(canvas(page)).toBeVisible();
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
    expect(await overflow()).toEqual([0, 0]);

    // The last input is below the fold until its panel scrolls, which leaves the page in place.
    const last = right(page).getByRole('textbox').last();
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(title(page)).toBeInViewport();
    expect(await page.evaluate<number>('scrollY')).toBe(0);
  });
}
