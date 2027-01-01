import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  canvas,
  exported,
  expectNoConsoleErrors,
  frame,
  itemIn,
  keys,
  open as openFolder,
  selected,
} from './canvas';
import { items, topLevelItems, treeItem } from './editor';

// A group turned 30° with padding, holding a turned rectangle, a repeated layer and a turned group;
// two overlapping rectangles, one turned; a half transparent group; a button.
const fixture = fileURLToPath(new URL('./fixtures/Grouping', import.meta.url));

expectNoConsoleErrors();
// Wide enough for the screen at 100 %, where a dashboard pixel is one canvas pixel.
test.use({ viewport: { width: 1600, height: 900 } });

const group = (page: Page, name: string) => treeItem(page, 'GroupItem', name);
const row = (page: Page, name: string) => items(page).getByText(name, { exact: true });
const written = async (page: Page) => exported(page, 'Grouping.djson');

async function open(page: Page) {
  await openFolder(page, fixture);
  await keys(page, 'Control+0');
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBe(800);
  await expect(canvas(page)).toHaveAttribute('width', '800');
}

// The canvas itself is read, without the outlines drawn over it, and compared in the page: handing
// the pixels over is slow.
const READ = `(() => { const c = document.querySelector('canvas');
  return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; })()`;

/** Keeps how the canvas looks now. */
async function remember(page: Page) {
  await frame(page);
  await frame(page);
  await page.evaluate(`window.beforeGrouping = ${READ}`);
}

/**
 * Waits until the canvas looks as it did before grouping. A group's edge along an item's softens that
 * edge's anti-aliased pixels, so a few may differ a little; a shift of one pixel changes far more.
 */
async function expectUnmoved(page: Page) {
  await frame(page);
  await frame(page);
  await expect
    .poll(() =>
      page.evaluate<number>(`(() => {
        const before = window.beforeGrouping, now = ${READ};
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

test('group and ungroup items without moving them or changing their order', async ({ page }) => {
  await open(page);
  const original = await written(page);
  await remember(page);
  await selectRows(page, 'front', 'tilted', 'turned');
  await page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: 'Group', exact: true })
    .click();
  const container = group(page, 'Group');
  await expect(container).toHaveAttribute('aria-selected', 'true');
  await expectUnmoved(page);
  expect(itemIn(await written(page), 'Group')['Childrens']).toMatchObject([
    { Name: 'turned' },
    { Name: 'tilted' },
    { Name: 'front' },
  ]);

  await keys(page, 'Control+Shift+g');
  await expect(container).toHaveCount(0);
  await expectSelected(page, '1', '2', '3');
  await expectUnmoved(page);

  await keys(page, 'Control+z', 'Control+z');
  await expect(topLevelItems(page)).toHaveCount(6);
  expect(await written(page)).toBe(original);
});
