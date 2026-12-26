import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { treeItem } from './editor';

// The text "count" shows a variable that counts the frames, so every live frame draws something
// new; the formula of "still" never changes, so nothing renders its editor again.
const fixture = fileURLToPath(new URL('./fixtures/Counting', import.meta.url));

const editor = (page: Page) => page.getByRole('region', { name: 'Formula editor' });
const formula = (page: Page) => editor(page).getByRole('textbox', { name: 'Formula text' });
const left = (page: Page) =>
  page.getByLabel('Inspected item').getByRole('textbox', { name: 'Left', exact: true });

let errors: string[];

test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

async function open(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(fixture);
  await treeItem(page, 'TextItem', 'still').click();
}

const openFormula = (page: Page) =>
  page.getByRole('button', { name: 'Edit formula of text' }).click();

test('the formula editor opens while every frame takes long to draw', async ({ page }) => {
  // As on a slow computer: the next frame is due before a frame's work ends.
  await page.addInitScript(`{
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      const end = performance.now() + 20;
      while (performance.now() < end);
      draw.apply(this, args);
    };
  }`);
  await open(page);
  await openFormula(page);
  await expect(formula(page)).toBeFocused({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('an editor that arrives late leaves the focus in the field the user went to', async ({
  page,
}) => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(/\/CodeEditor[-.][^/]*$/, async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await openFormula(page);
  await expect(editor(page)).toContainText('Loading the editor…');
  await left(page).focus();
  arrive();
  await expect(formula(page)).toBeVisible();
  await expect(left(page)).toBeFocused();
  expect(errors).toEqual([]);
});

test('a load that fails says so, and a reload tries it again', async ({ page }) => {
  // The pause before a change is saved, made longer: the reload has to wait for it.
  await page.addInitScript(`{
    const start = window.setTimeout;
    window.setTimeout = (run, ms, ...more) => start(run, ms === 500 ? 2500 : ms, ...more);
  }`);
  const code = /\/CodeEditor[-.][^/]*$/;
  await page.route(code, (route) => route.abort());
  await open(page);
  await left(page).fill('30');
  await left(page).press('Enter');
  await openFormula(page);
  await expect(editor(page).getByRole('alert')).toContainText('The editor could not be loaded.');

  await page.unroute(code);
  const reloaded = page.waitForEvent('load');
  await editor(page).getByRole('button', { name: 'Reload' }).click();
  await reloaded;
  await treeItem(page, 'TextItem', 'still').click();
  await expect(left(page)).toHaveValue('30');
  await openFormula(page);
  await expect(formula(page)).toBeFocused();
  // The browser's own report of the request that failed.
  expect(errors.filter((error) => !error.startsWith('Failed to load resource'))).toEqual([]);
});
