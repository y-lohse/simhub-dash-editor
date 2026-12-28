import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  items,
  openProblems,
  openTestValues,
  status,
  toggle,
  topLevelItems,
  treeItem,
} from './editor';

// Items in file order: a layer "back" holding a broken text "broken" and a text "fine", then a
// text "front".
const fixture = fileURLToPath(new URL('./fixtures/EditorLayout', import.meta.url));
const switching = fileURLToPath(new URL('./fixtures/ScreenSwitching', import.meta.url));
const revisionEndurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
);

const left = (page: Page) => page.getByRole('complementary', { name: 'Screens and items' });
const right = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties and test values' });
const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const preview = (page: Page) => page.getByRole('button', { name: 'Preview' });
const title = (page: Page) => page.getByRole('banner').getByRole('heading');
const speed = (page: Page) =>
  right(page).getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });

async function open(page: Page, path = fixture) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(path);
  await expect(canvas(page)).toBeVisible();
}

test('Preview leaves the top bar and the dashboard, and back finds everything as it was', async ({
  page,
}) => {
  await open(page);
  await toggle(treeItem(page, 'Layer', 'back'));
  await treeItem(page, 'TextItem', 'fine').click();
  await openTestValues(page);
  await speed(page).fill('42');
  await openProblems(page);

  await preview(page).click();
  await expect(left(page)).toBeHidden();
  await expect(right(page)).toBeHidden();
  await expect(status(page)).toBeHidden();
  await expect(page.getByRole('region', { name: 'Problem list' })).toBeHidden();
  await expect(canvas(page)).toBeVisible();
  await expect(title(page)).toBeVisible();

  await preview(page).click();
  await expect(speed(page)).toHaveValue('42');
  await expect(treeItem(page, 'TextItem', 'fine')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Problem list' })).toBeVisible();
});

test('the shown screen and the game state stay through Preview', async ({ page }) => {
  await open(page, switching);
  const garage = page.getByRole('button', { name: 'Garage', exact: true });
  await garage.click();
  await preview(page).click();
  await page.keyboard.press('Escape');
  await expect(garage).toHaveAttribute('aria-pressed', 'true');

  await preview(page).click();
  await page.getByRole('group', { name: 'Game state' }).getByText('In pits').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Pit lane', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('radio', { name: 'In pits' })).toBeChecked();
});

test('Esc leaves Preview, but closes an open menu first', async ({ page }) => {
  await open(page);
  await preview(page).click();
  await page.getByRole('button', { name: 'File' }).click();
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(left(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(left(page)).toBeVisible();
});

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
  await page.getByRole('group', { name: 'Game state' }).getByText('In pits').click();
  await expect(page.getByRole('button', { name: 'Pit lane', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const item = topLevelItems(page).first();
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
