import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, exported } from './canvas';
import { treeItem } from './editor';

// The fixture of formula-editor.spec.ts.
const fixture = fileURLToPath(new URL('./fixtures/Formulas', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const scale = (page: Page) => editor(page).getByRole('group', { name: 'Colour scale' });
const temperature = (page: Page) =>
  editor(page).getByRole('textbox', {
    name: 'DataCorePlugin.GameData.TyreTemperatureFrontLeft',
    exact: true,
  });

/** The canvas colour in the middle of "box", as `r,g,b`; `none` before a draw. */
const boxColour = (page: Page) =>
  page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    if (canvas === null || canvas.width <= 300) return 'none';
    const ratio = canvas.width / 800;
    const data = canvas.getContext('2d').getImageData(
      Math.round(550 * ratio), Math.round(350 * ratio), 1, 1).data;
    return data.slice(0, 3).join(',');
  })()`);

expectNoConsoleErrors();

test('a rectangle follows a tyre temperature on a colour scale, with undo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'RectangleItem', 'box').click();
  await page.getByRole('button', { name: 'Add formula to background', exact: true }).click();
  await expect(formula(page)).toBeFocused();

  // Chosen in the empty editor. Valid at once: blue to red over 0 to 100.
  await editor(page)
    .getByRole('radiogroup', { name: 'How the formula gives the colour' })
    .getByText('Colour scale')
    .click();
  await formula(page).click();
  await formula(page).pressSequentially('[TyreTemperatureFrontLeft]');
  await temperature(page).fill('85');
  await expect.poll(() => boxColour(page)).toBe('217,0,38');
  await temperature(page).fill('0');
  await expect.poll(() => boxColour(page)).toBe('0,0,255');

  const end = scale(page).getByRole('textbox', { name: 'End value', exact: true });
  await temperature(page).fill('85');
  await end.fill('85');
  await end.press('Enter');
  await expect.poll(() => boxColour(page)).toBe('255,0,0');
  expect(await exported(page, '.djson')).toContain('"EndColorValue":85');

  await page.evaluate('document.activeElement.blur()');
  await page.keyboard.press('Control+z');
  await expect(end).toHaveValue('100');
  await expect.poll(() => boxColour(page)).toBe('217,0,38');

  // Emptying the formula does not throw the scale away with it.
  await formula(page).press('Control+a');
  await formula(page).press('Delete');
  await expect(formula(page)).toHaveText('');
  await expect(end).toHaveValue('100');
});
