import { expect, test, type Page } from '@playwright/test';

// No edit in the UI changes a font or an image yet, so this mounts the app's own hooks and gives
// them edited packages. A string: e2e/ compiles without the DOM types. React comes from the URLs
// the app loaded it from, to get the same instance.
const mountHooks = `(async () => {
  const dependency = async (name) => {
    const entry = performance.getEntriesByType('resource')
      .find(({ name: url }) => url.includes('/deps/' + name + '.js'));
    const module = await import(entry.name);
    return module.default ?? module;
  };
  const React = await dependency('react');
  const { createRoot } = await dependency('react-dom_client');
  const hooks = await import('/src/app/use-dashboard-resources.ts');

  const closed = new Set();
  const close = ImageBitmap.prototype.close;
  ImageBitmap.prototype.close = function () { closed.add(this); close.call(this); };
  let decodes = 0;
  const decode = window.createImageBitmap;
  window.createImageBitmap = (...args) => { decodes++; return decode(...args); };

  const image = async (name) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    canvas.getContext('2d').fillRect(0, 0, 4, 4);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve); });
    return { path: name + '.png', bytes: new Uint8Array(await blob.arrayBuffer()) };
  };
  const font = async (url, family) => ({
    path: url, family, bytes: new Uint8Array(await (await fetch(url)).arrayBuffer()),
  });
  const fonts = {
    turret: await font('/e2e/fixtures/Editing/_SHFonts/TurretRoad-Regular.ttf', 'Turret Road'),
    din: await font('/fixtures/regression/_SHFonts/D-DINCondensed-Bold.ttf', 'D-DIN Condensed'),
  };
  const images = { a: await image('a'), b: await image('b'), c: await image('c') };
  const lists = {};
  const dashboard = (imageNames, fontNames) => ({
    folderName: 'Test',
    main: {
      fileName: 'Test.djson',
      dashboard: { Images: [...imageNames].map((Name) => ({ Name, Extension: '.png' })) },
      metadata: null,
      images: [...imageNames].map((name) => images[name]),
    },
    widgets: [],
    fonts: (lists[fontNames] ??= fontNames.split(' ').map((name) => fonts[name])),
    otherFiles: [],
  });

  const seen = { images: null, families: null, wentMissing: false, drewClosed: false };
  function View({ dashboardPackage }) {
    const loadedFonts = hooks.useDashboardFonts(dashboardPackage.fonts);
    const loadedImages = hooks.useDashboardImages(dashboardPackage);
    if (seen.images !== null && loadedImages === null) seen.wentMissing = true;
    if (seen.families !== null && loadedFonts === null) seen.wentMissing = true;
    if (loadedFonts !== null) seen.families = [...loadedFonts.families.values()];
    // The dashboard has one file.
    if (loadedImages !== null) seen.images = [...loadedImages.values()][0].images;
    React.useEffect(() => {
      for (const { bitmap } of seen.images?.values() ?? []) {
        if (closed.has(bitmap)) seen.drewClosed = true;
      }
    });
    return null;
  }

  for (const face of [...document.fonts]) document.fonts.delete(face);
  const root = createRoot(document.createElement('div'));
  window.show = (imageNames, fontNames) => {
    root.render(React.createElement(View, { dashboardPackage: dashboard(imageNames, fontNames) }));
  };
  window.unmount = () => { root.unmount(); };
  window.report = () => ({
    images: [...(seen.images?.keys() ?? [])].join(''),
    families: seen.families,
    pageFonts: [...document.fonts].map(({ family }) => family),
    decodes,
    closes: closed.size,
    wentMissing: seen.wentMissing,
    drewClosed: seen.drewClosed,
  });
})()`;

const report = (page: Page) => page.evaluate('window.report()');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Open folder…' })).toBeVisible();
  await page.evaluate(mountHooks);
  await page.evaluate(`window.show('ab', 'turret')`);
  await expect
    .poll(() => report(page))
    .toMatchObject({ images: 'ab', families: ['Turret Road'], decodes: 2, closes: 0 });
});

test('an added image is decoded alone, and a removed one is released', async ({ page }) => {
  await page.evaluate(`window.show('abc', 'turret')`);
  await expect.poll(() => report(page)).toMatchObject({ images: 'abc', decodes: 3, closes: 0 });
  await page.evaluate(`window.show('bc', 'turret')`);
  await expect.poll(() => report(page)).toMatchObject({ images: 'bc', decodes: 3, closes: 1 });
  expect(await report(page)).toMatchObject({ wentMissing: false, drewClosed: false });
});

test('an edit overtaken by the next one releases what it was loading', async ({ page }) => {
  await page.evaluate(`window.show('c', 'din')`);
  await page.evaluate(`window.show('a', 'turret')`);
  await expect
    .poll(() => report(page))
    .toMatchObject({ images: 'a', families: ['Turret Road'], pageFonts: ['Turret Road'] });
  await expect
    .poll(async () => {
      const { decodes, closes } = await page.evaluate<{ decodes: number; closes: number }>(
        'window.report()',
      );
      return decodes - closes;
    })
    .toBe(1);
  expect(await report(page)).toMatchObject({ wentMissing: false, drewClosed: false });
});

test('changed fonts replace the previous ones, which stay until then', async ({ page }) => {
  await page.evaluate(`window.show('ab', 'din')`);
  await expect
    .poll(() => report(page))
    .toMatchObject({
      families: ['D-DIN Condensed', 'D-DIN DINCondensed'],
      pageFonts: ['D-DIN Condensed', 'D-DIN DINCondensed'],
      decodes: 2,
      wentMissing: false,
    });
});

test('closing the dashboard releases everything', async ({ page }) => {
  await page.evaluate('window.unmount()');
  await expect.poll(() => report(page)).toMatchObject({ pageFonts: [], decodes: 2, closes: 2 });
});
