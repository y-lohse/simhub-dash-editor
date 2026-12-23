import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { LiveFrameRequest } from '../scripts/render/protocol';
import { readInput } from '../scripts/render/read-input';
import { renderOnPage } from './render-on-page';
import {
  LEFT_FLAG_ON_MS,
  revisionEnduranceLive,
  RIGHT_FLAG_ON_MS,
} from './revision-endurance-live';

const files = readInput(
  fileURLToPath(new URL('../fixtures/revision-endurance/Revision Endurance', import.meta.url)),
);

const frames: { title: string; live: LiveFrameRequest; screen: string; problems: string[] }[] = [
  {
    title: 'Main driving',
    live: revisionEnduranceLive('driving', RIGHT_FLAG_ON_MS),
    screen: 'Main',
    problems: [],
  },
  {
    title: 'Main driving left flag',
    live: revisionEnduranceLive('driving', LEFT_FLAG_ON_MS),
    screen: 'Main',
    problems: [],
  },
  {
    title: 'Garage idle',
    live: revisionEnduranceLive('idle', RIGHT_FLAG_ON_MS),
    screen: 'Garage',
    problems: [],
  },
];

test.skip(process.platform !== 'linux', 'Screen baselines are generated and compared on Linux.');
test.describe.configure({ mode: 'parallel' });

for (const { title, live, screen, problems } of frames) {
  test(`Revision Endurance live / ${title}`, async ({ page }) => {
    const response = await renderOnPage(page, { files, widget: null, screen: null, live });

    if (!response.ok) throw new Error(response.error);
    expect(response.loadWarnings).toEqual([]);
    expect(response.screens.map((shown) => shown.name)).toEqual([screen]);
    const [shown] = response.screens;
    expect(shown?.warnings).toEqual([]);
    expect(shown?.problems).toEqual(problems);
    const canvas = page.locator(`canvas[data-screen-index="${String(shown?.index)}"]`);
    await expect(canvas).toHaveAttribute('width', '1024');
    await expect(canvas).toHaveAttribute('height', '768');
    await expect(canvas).toHaveScreenshot(`Revision Endurance live - ${title}.png`, {
      scale: 'css',
      threshold: 0.01,
      maxDiffPixels: 0,
    });
  });
}
