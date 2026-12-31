import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { click, exported, open } from './canvas';
import { treeItem } from './editor';

const endurance = fileURLToPath(
  new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url),
);
const panel = (page: Page) => page.getByLabel('Inspected item', { exact: true });

async function checkBlink(page: Page) {
  const blinking = panel(page).getByRole('button', { name: /^Blinking/ });
  const reset = panel(page).getByRole('button', { name: 'Reset blink', exact: true });
  await expect(blinking).toHaveAccessibleName('Blinking');
  await expect(panel(page).getByRole('button', { name: /^Update rate/ })).toHaveAccessibleName(
    'Update rate',
  );
  await blinking.click();
  await expect(panel(page).getByRole('button', { name: 'Reset starts' })).toHaveCount(0);
  await expect(reset).toHaveCount(0);
  await panel(page).getByRole('switch', { name: 'Blink' }).click({ force: true });
  await expect(blinking.getByTitle('Has changed settings or formulas')).toHaveText('●');
  await reset.click();
  await expect(blinking).toHaveAccessibleName('Blinking');
  await expect(reset).toHaveCount(0);
}

test('a new rectangle only marks Blinking until Blink is reset', async ({ page }) => {
  await open(page, fileURLToPath(new URL('./fixtures/Adding', import.meta.url)));
  await page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: 'Rectangle', exact: true })
    .click();
  await click(page, 380, 60);
  await checkBlink(page);
});

test('Revision Endurance keeps written defaults without marking them', async ({ page }) => {
  await open(page, endurance);
  const before = await exported(page, 'Revision Endurance.djson');
  await treeItem(page, 'GroupItem', 'Gear').click();
  await checkBlink(page);
  expect(await exported(page, 'Revision Endurance.djson')).toBe(before);
});

test('one limited item marks Update rate for the selection until both limits are reset', async ({
  page,
}) => {
  await open(page, endurance);
  await treeItem(page, 'GroupItem', 'Gear').click();
  await treeItem(page, 'WidgetItem', 'TC').click({ modifiers: ['ControlOrMeta'] });
  const several = page.getByLabel('Inspected items', { exact: true });
  await expect(several.getByRole('button', { name: /^Blinking/ })).toHaveAccessibleName('Blinking');
  const rate = several.getByRole('button', { name: /^Update rate/ });
  await expect(rate).toContainText('●');
  await rate.click();
  await several.getByRole('button', { name: 'Reset skipped frames' }).click();
  await expect(rate).toContainText('●');
  await several.getByRole('button', { name: 'Reset minimum time (ms)' }).click();
  await expect(rate).not.toContainText('●');
});

test('a formula alone marks folded Blinking for one item', async ({ page }) => {
  await open(page, fileURLToPath(new URL('./fixtures/Adding', import.meta.url)));
  await page
    .getByRole('group', { name: 'Add an item' })
    .getByRole('button', { name: 'Rectangle', exact: true })
    .click();
  await click(page, 380, 60);
  const blinking = panel(page).getByRole('button', { name: /^Blinking/ });
  await expect(blinking).toHaveAccessibleName('Blinking');
  await blinking.click();
  await panel(page).getByRole('button', { name: 'Add formula to blink', exact: true }).click();
  const formula = page.getByRole('textbox', { name: 'Formula text' });
  await formula.press('Control+a');
  await formula.pressSequentially('false');
  await expect(
    panel(page).getByRole('button', { name: 'Edit formula of blink', exact: true }),
  ).toBeVisible();
  await blinking.click();
  await expect(blinking).toHaveAttribute('aria-expanded', 'false');
  await expect(blinking.getByTitle('Has changed settings or formulas')).toHaveText('●');
});
