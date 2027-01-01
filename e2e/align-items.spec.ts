import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, itemIn, keys, open, selected } from './canvas';
import { treeItem } from './editor';

// 800 × 480: "speed" at 40,40 (100 × 60), "gear" at 190,160 (60 × 80), "fuel" at 500,250
// (80 × 40), and "bound" at 600,380, whose Left formula puts it at 620.
const fixture = fileURLToPath(new URL('./fixtures/Arranging', import.meta.url));

expectNoConsoleErrors();

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const row = (page: Page, name: string) => treeItem(page, 'RectangleItem', name);

async function expectPositions(page: Page, ...expected: [string, number, number][]) {
  await expect
    .poll(async () => {
      const djson = await exported(page, 'Arranging.djson');
      return expected.map(([name]) => {
        const item = itemIn(djson, name);
        return [name, item['Left'], item['Top']];
      });
    })
    .toEqual(expected);
}

async function select(page: Page, ...names: string[]) {
  for (const [i, name] of names.entries()) {
    await row(page, name).click(i === 0 ? {} : { modifiers: ['ControlOrMeta'] });
  }
  await expect(selected(page)).toHaveCount(names.length);
}

test('align three items, distribute them, undo the distribution', async ({ page }) => {
  await open(page, fixture);
  await select(page, 'speed', 'gear', 'fuel');
  await button(page, 'Align top').click();
  const aligned: [string, number, number][] = [
    ['speed', 40, 40],
    ['gear', 190, 40],
    ['fuel', 500, 40],
  ];
  await expectPositions(page, ...aligned);
  // From 40 to 580, 240 of items: two gaps of 150.
  await button(page, 'Distribute horizontally').click();
  const distributed: [string, number, number][] = [
    ['speed', 40, 40],
    ['gear', 290, 40],
    ['fuel', 500, 40],
  ];
  await expectPositions(page, ...distributed);
  await keys(page, 'Control+z');
  await expectPositions(page, ...aligned);
  await expect(selected(page)).toHaveCount(3);
});
