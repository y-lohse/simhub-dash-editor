import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported, itemIn, keys, open, selected } from './canvas';
import { treeItem } from './editor';

// 800 × 480: "speed" at 40,40 (100 × 60), "gear" at 190,160 (60 × 80), "fuel" at 500,250.
const fixture = fileURLToPath(new URL('./fixtures/Arranging', import.meta.url));

expectNoConsoleErrors();

type Press = { key: string; code: string; altKey?: true; ctrlKey?: true; shiftKey?: true };

const RIGHT: Press = { key: 'd', code: 'KeyD', altKey: true };
const BOTTOM: Press = { key: 's', code: 'KeyS', altKey: true };
const GROUP: Press = { key: 'g', code: 'KeyG', ctrlKey: true };
const UNGROUP: Press = { key: 'G', code: 'KeyG', ctrlKey: true, shiftKey: true };

/**
 * Presses keys faster than the canvas draws: as between two key presses of a user, React has
 * rendered before the next one, but no animation frame has passed.
 */
async function burst(page: Page, ...presses: Press[]) {
  // As text: the specs are not typed for the DOM.
  await page.evaluate(`(async () => {
    for (const press of ${JSON.stringify(presses)}) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { ...press, bubbles: true }));
      await Promise.resolve();
    }
  })()`);
}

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
    await treeItem(page, 'RectangleItem', name).click(
      i === 0 ? {} : { modifiers: ['ControlOrMeta'] },
    );
  }
  await expect(selected(page)).toHaveCount(names.length);
}

test('a second alignment pressed before the redraw acts on the first', async ({ page }) => {
  await open(page, fixture);
  await select(page, 'speed');
  await burst(page, RIGHT, BOTTOM);
  await expectPositions(page, ['speed', 700, 420]);
  // Each is its own step.
  await keys(page, 'Control+z');
  await expectPositions(page, ['speed', 700, 40]);
  await keys(page, 'Control+z');
  await expectPositions(page, ['speed', 40, 40]);
});

test('grouping and ungrouping pressed before the redraw both happen', async ({ page }) => {
  await open(page, fixture);
  await select(page, 'speed', 'gear');
  await burst(page, BOTTOM, GROUP, UNGROUP);
  await expectPositions(page, ['speed', 40, 180], ['gear', 190, 160]);
  const group = treeItem(page, 'GroupItem', 'Group');
  await expect(group).toHaveCount(0);
  await keys(page, 'Control+z');
  await expect(group).toHaveCount(1);
  await keys(page, 'Control+z');
  await expect(group).toHaveCount(0);
  await expectPositions(page, ['speed', 40, 180]);
  await keys(page, 'Control+z');
  await expectPositions(page, ['speed', 40, 40], ['gear', 190, 160]);
});
