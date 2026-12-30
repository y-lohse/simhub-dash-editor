import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  exported,
  expectNoConsoleErrors,
  frame,
  itemIn,
  keys,
  open as openFolder,
  selected,
} from './canvas';
import { items, toggle, topLevelItems, treeItem } from './editor';

// A group turned 30° with padding, holding a turned rectangle, a repeated layer and a turned group;
// two overlapping rectangles, one turned; a half transparent group; a button.
const fixture = fileURLToPath(new URL('./fixtures/Grouping', import.meta.url));

expectNoConsoleErrors();
// Wide enough for the screen at 100 %, where a dashboard pixel is one canvas pixel.
test.use({ viewport: { width: 1600, height: 900 } });

const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
const rectangle = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);
const group = (page: Page, name: string) => treeItem(page, 'GroupItem', name);
const layer = (page: Page, name: string) => treeItem(page, 'Layer', name);
const row = (page: Page, name: string) => items(page).getByText(name, { exact: true });
const notice = (page: Page) => page.getByRole('region', { name: 'Canvas' }).getByRole('alert');
const menu = (page: Page) => page.getByRole('menu');
const entry = (page: Page, label: string) =>
  menu(page).getByRole('menuitem', { name: new RegExp(`^${label}`) });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const written = async (page: Page) => exported(page, 'Grouping.djson');

async function open(page: Page) {
  await openFolder(page, fixture);
  await keys(page, 'ControlOrMeta+0');
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBe(800);
  await expect(canvas(page)).toHaveAttribute('width', '800');
}

// The canvas itself is read, without the outlines drawn over it, and compared in the page: handing
// the pixels over is slow.
const READ = `(() => { const c = document.querySelector('canvas');
  return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; })()`;

/** Keeps how the canvas looks now under `name`. */
async function remember(page: Page, name: string) {
  await frame(page);
  await frame(page);
  await page.evaluate(`window['${name}'] = ${READ}`);
}

/**
 * Waits until the canvas looks as it did at `name`. A group's edge along an item's softens that
 * edge's anti-aliased pixels, so a few may differ a little; a shift of one pixel changes far more.
 */
async function expectUnmoved(page: Page, name: string) {
  await frame(page);
  await frame(page);
  await expect
    .poll(() =>
      page.evaluate<number>(`(() => {
        const before = window['${name}'], now = ${READ};
        let off = 0;
        for (let i = 0; i < before.length; i += 4) {
          if ([0, 1, 2].some((c) => Math.abs(now[i + c] - before[i + c]) > 48)) off += 1;
        }
        return off;
      })()`),
    )
    .toBeLessThanOrEqual(12);
}

async function selectRows(page: Page, ...names: string[]) {
  for (const [i, name] of names.entries()) {
    await row(page, name).click(i === 0 ? {} : { modifiers: ['ControlOrMeta'] });
  }
}

async function expectSelected(page: Page, ...paths: string[]) {
  await expect
    .poll(async () => {
      const all = await selected(page).all();
      const found = await Promise.all(all.map((each) => each.getAttribute('data-path')));
      return found.sort();
    })
    .toEqual([...paths].sort());
}

for (const [keysOfKind, name] of [
  ['ControlOrMeta+g', 'Group'],
  ['ControlOrMeta+Alt+g', 'Layer'],
] as const) {
  test(`${name} in the add bar wraps two items in one undo step`, async ({ page }) => {
    await open(page);
    const original = await written(page);
    await selectRows(page, 'front', 'tilted');
    const bar = page.getByRole('group', { name: 'Add an item' });
    const action = bar.getByRole('button', { name, exact: true });
    await expect(action).toBeVisible();
    await action.click();
    await expect(action).not.toHaveAttribute('aria-pressed');
    await expect(treeItem(page, name === 'Group' ? 'GroupItem' : 'Layer', name)).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(itemIn(await written(page), name)['Childrens']).toMatchObject([
      { Name: 'tilted' },
      { Name: 'front' },
    ]);
    await keys(page, 'ControlOrMeta+z');
    expect(await written(page)).toBe(original);
  });

  test(`${name}, ungroup and undo move nothing`, async ({ page }) => {
    await open(page);
    await remember(page, 'before');
    const original = await written(page);
    // Chosen front first: they keep their order.
    await selectRows(page, 'front', 'tilted', 'turned');
    await keys(page, keysOfKind);
    const container = treeItem(page, name === 'Group' ? 'GroupItem' : 'Layer', name);
    await expect(container).toHaveAttribute('aria-selected', 'true');
    await expectSelected(page, '1');
    await expectUnmoved(page, 'before');
    await expect(notice(page)).toHaveCount(0);
    const wrapped = itemIn(await written(page), name)['Childrens'];
    expect(wrapped).toMatchObject([{ Name: 'turned' }, { Name: 'tilted' }, { Name: 'front' }]);

    await keys(page, 'ControlOrMeta+Shift+g');
    await expect(container).toHaveCount(0);
    await expectSelected(page, '1', '2', '3');
    await expectUnmoved(page, 'before');
    await expect(notice(page)).toHaveCount(0);

    await keys(page, 'ControlOrMeta+z');
    await expect(container).toHaveAttribute('aria-selected', 'true');
    await expectUnmoved(page, 'before');
    await keys(page, 'ControlOrMeta+z');
    await expect(topLevelItems(page)).toHaveCount(6);
    await expectSelected(page, '1', '2', '3');
    await expectUnmoved(page, 'before');
    expect(await written(page)).toBe(original);
  });

  test(`${name} inside a turned group with padding moves nothing`, async ({ page }) => {
    await open(page);
    await remember(page, 'before');
    await toggle(group(page, 'turned'));
    await selectRows(page, 'a', 'copies');
    await keys(page, keysOfKind);
    await expect(treeItem(page, name === 'Group' ? 'GroupItem' : 'Layer', name)).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expectUnmoved(page, 'before');
    await keys(page, 'ControlOrMeta+Shift+g');
    await expect(layer(page, 'copies')).toHaveAttribute('aria-selected', 'true');
    await expectUnmoved(page, 'before');
  });
}

test('ungrouping a turned group and the group inside it moves nothing', async ({ page }) => {
  await open(page);
  await remember(page, 'before');
  await toggle(group(page, 'turned'));
  await selectRows(page, 'turned');
  await keys(page, 'ControlOrMeta+Shift+g');
  // Nothing of what went with it showed, so there is nothing to say.
  await expect(group(page, 'turned')).toHaveCount(0);
  await expectSelected(page, '1', '2', '3');
  await expectUnmoved(page, 'before');
  await expect(notice(page)).toHaveCount(0);
  await selectRows(page, 'inner');
  await keys(page, 'ControlOrMeta+Shift+g');
  await expect(group(page, 'inner')).toHaveCount(0);
  await expectUnmoved(page, 'before');
  await expect(notice(page)).toHaveCount(0);
  await keys(page, 'ControlOrMeta+z', 'ControlOrMeta+z');
  await expect(group(page, 'turned')).toHaveAttribute('aria-selected', 'true');
  await expectUnmoved(page, 'before');
});

test('says what went with an ungrouped container', async ({ page }) => {
  await open(page);
  await selectRows(page, 'faded');
  await keys(page, 'ControlOrMeta+Shift+g');
  await expect(notice(page)).toContainText(
    '“faded” is gone, and with it its opacity: the screen may look different.',
  );
});

test('with nothing selected, the buttons add an empty group and layer', async ({ page }) => {
  await open(page);
  await button(page, 'Group').hover();
  await expect(page.getByRole('tooltip')).toContainText('A group is a box that can line up');
  await button(page, 'Group').click();
  await expect(group(page, 'Group')).toHaveAttribute('aria-selected', 'true');
  await expect(selected(page)).toHaveCount(1);
  expect(itemIn(await written(page), 'Group')).toMatchObject({
    Left: 300,
    Top: 190,
    Width: 200,
    Height: 100,
    Childrens: [],
  });
  await keys(page, 'Escape');
  await button(page, 'Layer').hover();
  await expect(page.getByRole('tooltip')).toContainText('A layer is a folder that can repeat');
  await button(page, 'Layer').click();
  await expect(layer(page, 'Layer')).toHaveAttribute('aria-selected', 'true');
  await expect(topLevelItems(page)).toHaveCount(8);
});

test('the menu groups and ungroups, and says why a button cannot be ungrouped', async ({
  page,
}) => {
  await open(page);
  await row(page, 'press').click({ button: 'right' });
  await expect(entry(page, 'Ungroup')).toHaveAttribute('data-disabled');
  await expect(menu(page)).toContainText('Buttons cannot be ungrouped.');
  await keys(page, 'Escape');
  await expect(menu(page)).toHaveCount(0);
  await row(page, 'back').click({ button: 'right' });
  await entry(page, 'Layer').click();
  await expect(layer(page, 'Layer')).toHaveAttribute('aria-selected', 'true');
  await row(page, 'Layer').click({ button: 'right' });
  await entry(page, 'Ungroup').click();
  await expect(rectangle(page, 'back')).toHaveAttribute('aria-selected', 'true');
  await row(page, 'back').click({ button: 'right' });
  await entry(page, 'Group').click();
  await expect(group(page, 'Group')).toHaveAttribute('aria-selected', 'true');
});

test('all of the menu is in a small window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFolder(page, fixture);
  await row(page, 'back').click({ button: 'right' });
  await expect(entry(page, 'Cut')).toBeInViewport({ ratio: 1 });
  await expect(entry(page, 'Ungroup')).toBeInViewport({ ratio: 1 });
});

test('the browser does not look for the next match', async ({ page }) => {
  await open(page);
  await page.evaluate(
    `window.addEventListener('keydown', (e) => { if (e.code === 'KeyG') window.kept = e.defaultPrevented; })`,
  );
  // Also with nothing selected to ungroup.
  await keys(page, 'ControlOrMeta+Shift+g');
  expect(await page.evaluate('window.kept')).toBe(true);
  await click(page, 100, 60);
  await keys(page, 'ControlOrMeta+g');
  expect(await page.evaluate('window.kept')).toBe(true);
  await expect(group(page, 'Group')).toHaveCount(1);
});

test.describe('on a Mac', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  });

  test('Cmd + Option + G, which types ©, makes a layer', async ({ page }) => {
    await open(page);
    await selectRows(page, 'back');
    // Playwright types no Option characters: what Chrome sends for a US keyboard.
    await page.evaluate(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: '©', code: 'KeyG', metaKey: true, altKey: true, cancelable: true }))`,
    );
    await expect(layer(page, 'Layer')).toHaveAttribute('aria-selected', 'true');
  });
});
