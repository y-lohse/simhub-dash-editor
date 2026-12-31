import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { expectNoConsoleErrors } from './canvas';
import { saved, treeItem } from './editor';
import { withoutUserFiles } from './user-files';

const editing = fileURLToPath(new URL('./fixtures/Editing', import.meta.url));

expectNoConsoleErrors();

// Creating is in new-dashboard.spec.ts, and opening by the inputs in most others.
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
  await saved(page);
  await expect(page.locator('[data-file-state]')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Allow saving' })).toHaveCount(0);
  await page.reload();
  await expect(treeItem(page, 'TextItem', 'velocity')).toBeVisible();

  // Its changes are in no file yet.
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const next = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open folder…' }).click();
  await (await next).setFiles(editing);
  const question = page.getByRole('dialog', { name: 'Open another dashboard?' });
  await expect(question).toContainText('changes that you have not exported.');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export to SimHub' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const djson = files['Editing\\Editing.djson'];
  expect(djson === undefined ? '' : strFromU8(djson)).toContain('"Name":"velocity"');
});
