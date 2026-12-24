// What the specs that move and resize items on the canvas share.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

/** Fails a test of the file that calls it when the browser console shows an error. */
export function expectNoConsoleErrors() {
  let errors: string[];
  test.beforeEach(({ page }) => {
    errors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
  });
  test.afterEach(() => {
    expect(errors).toEqual([]);
  });
}

export const canvas = (page: Page) => page.getByRole('img', { name: 'Screen preview' });
export const selected = (page: Page) => page.getByTestId('selected-outline');
export async function open(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('Open a dashboard folder').setInputFiles(folder);
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(400);
}

export const frame = (page: Page) =>
  page.evaluate('new Promise((done) => requestAnimationFrame(() => setTimeout(done)))');

/** Where a dashboard point of an 800 × 480 screen is on the page, while all of it is in view. */
export async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  await frame(page);
  const box = await canvas(page).boundingBox();
  if (box === null) throw new Error('Not laid out');
  return [box.x + (x / 800) * box.width, box.y + (y / 480) * box.height];
}

export async function click(page: Page, x: number, y: number) {
  await page.mouse.click(...(await at(page, x, y)));
}

export async function press(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)));
  await page.mouse.down();
}

export async function moveTo(page: Page, x: number, y: number) {
  await page.mouse.move(...(await at(page, x, y)), { steps: 5 });
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  await press(page, ...from);
  await moveTo(page, ...to);
  await page.mouse.up();
}

export async function keys(page: Page, ...pressed: string[]) {
  for (const key of pressed) await page.keyboard.press(key);
}

/** The first selected outline's corners, in CSS pixels of the canvas area. */
export async function corners(page: Page): Promise<[number, number][]> {
  await frame(page);
  await frame(page);
  const points = await selected(page).first().getAttribute('points');
  if (points === null) throw new Error('No outline');
  return points.split(' ').map((point) => {
    const [x = NaN, y = NaN] = point.split(',').map(Number);
    return [x, y];
  });
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The item named `name` in a dashboard's JSON text, at any depth. */
export function itemIn(djson: string, name: string): Json {
  const find = (value: unknown): Json | undefined => {
    if (!isObject(value)) return undefined;
    if (value['Name'] === name && '$type' in value) return value;
    return Object.values(value)
      .map(find)
      .find((found) => found !== undefined);
  };
  const found = find(JSON.parse(djson.replace(/^\uFEFF/, '')));
  if (found === undefined) throw new Error(`No item ${name}`);
  return found;
}

export async function exported(page: Page, file: string): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export/ }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  const name = Object.keys(files).find((entry) => entry.endsWith(file));
  const bytes = name === undefined ? undefined : files[name];
  if (bytes === undefined) throw new Error(`No ${file} in the export`);
  return strFromU8(bytes);
}
