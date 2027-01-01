import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './canvas';
import { openTestValues, screenRow } from './editor';

const fixture = fileURLToPath(new URL('./fixtures/ScreenSettings', import.meta.url));

expectNoConsoleErrors();

// The warning covers the centre of the race or practice box, not its left edge.
const colours = (page: Page) =>
  page.evaluate<number[][]>(`(() => {
    const canvas = document.querySelector('canvas[aria-label="Screen preview"]');
    if (!canvas || canvas.width <= 300) return [];
    const context = canvas.getContext('2d');
    return [400, 220].map(x => Array.from(
      context.getImageData(x * canvas.width / 800, canvas.height / 2, 1, 1).data.slice(0, 3)
    ));
  })()`);

test('change a role, switch screens with an on/off formula and show a pit overlay', async ({
  page,
}) => {
  await open(page, fixture);
  const settings = page.getByRole('region', { name: 'Screen settings' });
  const editor = page.getByRole('region', { name: 'Formula editor' });
  const formula = editor.getByRole('textbox', { name: 'Formula text' });
  const red = [255, 0, 0];
  const green = [0, 255, 0];
  const yellow = [255, 255, 0];
  await expect.poll(() => colours(page)).toEqual([red, red]);
  await settings.getByRole('checkbox', { name: 'Idle' }).check();
  await expect(screenRow(page, 'Race')).toHaveAccessibleDescription(/Idle/);
  await settings.getByRole('button', { name: 'Add formula to on/off formula' }).click();
  await expect(formula).toBeFocused();
  await page.keyboard.insertText('if([LapInvalidated], 0, 1)');
  await expect(
    settings.getByRole('group', { name: 'On/off formula' }).getByLabel('Result'),
  ).toHaveText('1');

  await screenRow(page, 'Pit warning').click();
  await settings.getByLabel('Kind', { exact: true }).selectOption({ label: 'Overlay' });
  await settings.getByRole('button', { name: 'Add formula to trigger formula' }).click();
  await formula.pressSequentially('[IsInPitLane]');
  await expect(
    settings.getByRole('group', { name: 'Trigger formula' }).getByLabel('Result'),
  ).toHaveText('0');
  await openTestValues(page);
  await page
    .getByRole('tabpanel', { name: 'Test values' })
    .getByRole('group', { name: 'DataCorePlugin.GameData.LapInvalidated', exact: true })
    .getByRole('switch')
    .check();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await expect(screenRow(page, 'Practice')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => colours(page)).toEqual([green, green]);
  await editor
    .getByRole('switch', { name: 'DataCorePlugin.GameData.IsInPitLane', exact: true })
    .check();
  await expect.poll(() => colours(page)).toEqual([yellow, green]);
});
