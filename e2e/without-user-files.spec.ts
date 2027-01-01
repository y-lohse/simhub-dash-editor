import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { expectNoConsoleErrors } from './canvas';
import { openTestValues, saved, treeItem } from './editor';
import { withoutUserFiles } from './user-files';

const editing = fileURLToPath(new URL('./fixtures/Editing', import.meta.url));

expectNoConsoleErrors();

test('a browser that cannot save to files opens, reloads and exports as before', async ({
  page,
}) => {
  await withoutUserFiles(page);
  await page.goto('/');
  const sentence = page.getByText(
    'This browser cannot save dashboards to your files, which Chrome and Edge can.',
  );
  await expect(sentence).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open folder…' }).click();
  await (await chooser).setFiles(editing);

  await treeItem(page, 'TextItem', 'speed').dblclick();
  await expect(sentence).toHaveCount(0);
  await page.keyboard.type('velocity');
  await page.keyboard.press('Enter');
  await openTestValues(page);
  const speed = page.getByRole('textbox', { name: 'DataCorePlugin.GameData.SpeedKmh' });
  await speed.fill('42');
  await saved(page);
  await expect(page.locator('[data-file-state]')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Allow saving' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export to SimHub' })).toBeVisible();
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();

  await openTestValues(page);
  await expect(speed).toHaveValue('42');

  // Its changes are in no file yet.
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const next = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();
  await (await next).setFiles(editing);
  const question = page.getByRole('dialog', { name: 'Open another dashboard?' });
  await expect(question).toContainText('changes that you have not exported.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);

  await expect(speed).toHaveValue('42');
  await page.getByRole('button', { name: 'Add a vertical guide' }).press('Enter');
  const position = page.getByRole('textbox', { name: 'Left of the guide' });
  await expect(position).toBeFocused();
  await position.fill('123');
  await position.press('Enter');
  await expect(page.getByRole('button', { name: 'Vertical guide at 123' })).toBeVisible();
  await page.getByRole('region', { name: 'Canvas' }).drop({
    files: fileURLToPath(
      new URL('../fixtures/revision-endurance/Revision Endurance.simhubdash', import.meta.url),
    ),
  });
  const download = page.waitForEvent('download');
  await question.getByRole('button', { name: 'Export and open' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  await expect(
    page.getByRole('heading', { name: 'Revision Endurance', exact: true }).first(),
  ).toBeVisible();
  expect(files['Editing\\Editing.djson.png']).toBeDefined();
  const text = (name: string) => strFromU8(files[`Editing\\${name}`] ?? new Uint8Array());
  expect(text('Editing.djson')).toContain('"Name":"velocity"');
  expect(text('dash-editor.json')).toContain('"x": [123]');
});
