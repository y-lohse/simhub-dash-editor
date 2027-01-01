import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { canvas, exported, expectNoConsoleErrors, itemIn, keys, open } from './canvas';
import { fileRow, items, toggle, treeItem } from './editor';
const board = fileURLToPath(new URL('./fixtures/IntoWidget', import.meta.url));

expectNoConsoleErrors();
// Wide enough for each screen at 100 %, where a dashboard pixel is one canvas pixel.
test.use({ viewport: { width: 1900, height: 1000 } });

const row = (page: Page, name: string) => items(page).getByText(name, { exact: true });
const menu = (page: Page) => page.getByRole('menu');
const entry = (page: Page) => menu(page).getByRole('menuitem', { name: 'Turn into a widget…' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Turn into a widget' });
const name = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name' });

test('turn selected items into a widget and undo without losing the originals', async ({
  page,
}) => {
  await open(page, board);
  await keys(page, 'ControlOrMeta+0');
  await expect(canvas(page)).toHaveAttribute('width', '800');
  const original = await exported(page, 'IntoWidget.djson');
  // The first row ends at 70, the next starts at 80. Ignore the selection overlay.
  const picture = (height: number) =>
    page.evaluate<string>(`(() => {
    const canvas = document.querySelector('[aria-label="Screen preview"]');
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = ${String(height)};
    copy.getContext('2d').drawImage(canvas, 0, 0);
    return copy.toDataURL();
  })()`);
  const before = await picture(480);
  const firstRow = await picture(75);

  await row(page, 'script').click({ button: 'right' });
  await entry(page).click();
  await expect(
    dialog(page).getByRole('list', { name: 'Formulas' }).getByRole('listitem'),
  ).toHaveCount(2);
  await keys(page, 'Escape');
  await expect(dialog(page)).toHaveCount(0);
  expect(await exported(page, 'IntoWidget.djson')).toBe(original);

  await toggle(treeItem(page, 'Layer', 'rows'));
  await row(page, 'line').click();
  await row(page, 'bar').click({ modifiers: ['ControlOrMeta'] });
  await row(page, 'number').click({ modifiers: ['ControlOrMeta'] });
  await row(page, 'bar').click({ button: 'right' });
  await entry(page).click();
  await expect(dialog(page).getByRole('list', { name: 'Changes' })).toContainText(
    'The other copies of “rows” will lack these items.',
  );
  await name(page).fill('Row');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(treeItem(page, 'WidgetItem', 'Row')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'line')).toHaveCount(0);
  await expect(fileRow(page, 'Row')).toBeVisible();
  await expect.poll(() => picture(75)).toBe(firstRow);
  const widget = await exported(page, 'Row.djson');
  expect(itemIn(widget, 'line')).toMatchObject({
    BackgroundColor: itemIn(original, 'line')['BackgroundColor'],
  });
  expect(itemIn(widget, 'bar')).toMatchObject({
    Bindings: {
      Width: { Formula: { Expression: '[variable.RepeatIndex] * 40 + [variable.Step]' } },
    },
  });
  expect(itemIn(widget, 'number')).toMatchObject({
    Bindings: { Text: { Formula: { Expression: "'row ' + [variable.RepeatIndex]" } } },
  });
  expect(itemIn(await exported(page, 'IntoWidget.djson'), 'Row')['Variables']).toMatchObject({
    DashboardVariables: [
      { VariableName: 'Step', ValueExpression: { Expression: '[variable.Step]' } },
      { VariableName: 'RepeatIndex', ValueExpression: { Expression: 'repeatindex()' } },
    ],
  });
  await page.evaluate('document.activeElement.blur()');
  await keys(page, 'Control+z');
  await expect(row(page, 'line')).toHaveCount(1);
  await expect(fileRow(page, 'Row')).toHaveCount(0);
  await expect.poll(() => picture(480)).toBe(before);
  expect(await exported(page, 'IntoWidget.djson')).toBe(original);
});
