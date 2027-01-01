import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors } from './canvas';
import { treeItem, writeFormula } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Colour picker' });
const saturation = (page: Page) =>
  picker(page).getByRole('slider', { name: 'Saturation and brightness' });

/** The canvas colour at a point of the background of "label", as `r,g,b`; `none` before a draw. */
const labelColour = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(30 * ratio), Math.round(50 * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

expectNoConsoleErrors();

test('a colour in a formula is picked from its swatch, in one undo step', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'label').click();
  await page.getByRole('button', { name: 'Add formula to background', exact: true }).click();
  await expect(formula(page)).toBeFocused();
  await writeFormula(page, "'#FF202060'");
  await expect(formula(page)).toHaveText("'#FF202060'");

  await editor(page).getByRole('button', { name: 'Pick colour #FF202060' }).click();
  await expect(saturation(page)).toBeFocused();
  const box = await saturation(page).boundingBox();
  if (box === null) throw new Error('No picker');
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.2);
  // The text and the canvas follow while the picker is open.
  await expect(formula(page)).not.toHaveText("'#FF202060'");
  await expect.poll(() => labelColour(page)).not.toBe('32,32,96');
  await page.keyboard.press('Enter');
  await expect(picker(page)).toHaveCount(0);
  await expect(formula(page)).toBeFocused();

  // The app's undo takes back the colour, and not the formula added before it.
  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expect(formula(page)).toHaveText("'#FF202060'");
  await expect.poll(() => labelColour(page)).toBe('32,32,96');
});
