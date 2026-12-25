import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  click,
  expectNoConsoleErrors,
  exported,
  itemIn,
  keys,
  open,
  press,
  selected,
} from './canvas';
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

const START: [string, number, number][] = [
  ['speed', 40, 40],
  ['gear', 190, 160],
  ['fuel', 500, 250],
];

test('align three items, distribute them, undo both', async ({ page }) => {
  await open(page, fixture);
  await expect(button(page, 'Align left')).toHaveCount(0);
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
  await expect(selected(page)).toHaveCount(3);
  // Neither leaves an undo step when there is nothing to do.
  await button(page, 'Align top').click();
  await button(page, 'Distribute horizontally').click();
  await keys(page, 'Control+z');
  await expectPositions(page, ...aligned);
  await keys(page, 'Control+z');
  await expectPositions(page, ...START);
  await expect(selected(page)).toHaveCount(3);
});

test('the shortcuts align, but not from a text field, a menu or Preview', async ({ page }) => {
  await open(page, fixture);
  await select(page, 'speed');
  const width = page.getByLabel('Inspected item').getByRole('textbox', { name: 'Width' });
  await width.focus();
  await keys(page, 'Alt+d', 'Alt+s');
  await page.getByRole('button', { name: 'File' }).click();
  // The menu takes the focus after it shows, and only then hears Esc.
  await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
  await keys(page, 'Alt+d', 'Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview' }).click();
  await keys(page, 'Alt+d');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expectPositions(page, ...START);

  // One item goes to the screen's edges and middle. Not while the mouse button is down.
  await press(page, 90, 70);
  await keys(page, 'Alt+d');
  await page.mouse.up();
  await expectPositions(page, ...START);
  await click(page, 90, 70);
  // One at a time: a shortcut is ignored until the canvas has drawn the move before it.
  await keys(page, 'Alt+d');
  await expectPositions(page, ['speed', 700, 40]);
  await keys(page, 'Alt+s');
  await expectPositions(page, ['speed', 700, 420]);
  await keys(page, 'Alt+h');
  await expectPositions(page, ['speed', 350, 420]);
  await keys(page, 'Alt+v');
  await expectPositions(page, ['speed', 350, 210]);
  await keys(page, 'Alt+a');
  await expectPositions(page, ['speed', 0, 210]);
  await keys(page, 'Alt+w');
  await expectPositions(page, ['speed', 0, 0]);
  // What Option types on a Mac.
  await page.evaluate(
    "window.dispatchEvent(new KeyboardEvent('keydown', { key: '∂', code: 'KeyD', altKey: true }))",
  );
  await expectPositions(page, ['speed', 700, 0]);
});

test('a button that cannot move everything says why, also to the keyboard', async ({ page }) => {
  await open(page, fixture);
  await select(page, 'speed', 'bound');
  const left = button(page, 'Align left');
  const reason = '“bound”: A formula sets Left, so moving cannot change it.';
  await expect(left).toHaveAttribute('aria-disabled', 'true');
  await expect(left).toHaveAccessibleDescription(reason);
  // Reached with the keyboard, which is what shows a tooltip on focus.
  await button(page, 'Align centre').focus();
  await keys(page, 'Shift+Tab');
  await expect(left).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveText(reason);
  await keys(page, 'Enter', 'Alt+a');
  await expect(button(page, 'Distribute vertically')).toHaveAccessibleDescription(
    'Distributing needs three items.',
  );
  // The formula holds Left only.
  await button(page, 'Align top').click();
  await expectPositions(page, ['speed', 40, 40], ['bound', 600, 40]);
  // In static mode the written values are aligned.
  await keys(page, 's');
  await expect(left).toHaveAttribute('aria-disabled', 'false');
  await left.click();
  await expectPositions(page, ['speed', 40, 40], ['bound', 40, 40]);
});
