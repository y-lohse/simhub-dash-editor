import { describe, expect, it } from 'vitest';
import type { DashboardFile, DashboardPackage, Screen } from './dashboard';
import { addScreen, deleteScreen, duplicateScreen, moveScreen } from './edit-screens';
import { deleteWidget, duplicateWidget, renameWidget } from './edit-widgets';
import { pictureSize, previewPictures, withPreviewPictures } from './preview-pictures';

const file = (fileName: string, Screens: Screen[]): DashboardFile => ({
  fileName,
  dashboard: { Screens },
  metadata: null,
  images: null,
});

const bytes = new Uint8Array([1]);
const at = (path: string) => ({ path, bytes });

const dashboard: DashboardPackage = {
  folderName: 'Dash',
  main: file('Dash.djson', [
    { Name: 'Garage', IdleScreen: true },
    { Name: 'Race', InGameScreen: true },
    { Name: 'Pit', PitScreen: true },
  ]),
  widgets: [file('Dial.djson', [{ Name: 'Dial' }])],
  fonts: [],
  otherFiles: [
    'Dash.djson.png',
    'Dash.djson.00.png',
    'Dash.djson.01.png',
    'Dash.djson.02.png',
    'Dash.djson.carclasses',
    'Dash 2.djson.00.png',
    'images/Dash.png',
  ].map(at),
};

/** Each picture's name with the name of the screen it shows. */
const pictures = ({ main }: DashboardPackage) =>
  previewPictures(main).map(({ path, screenIndex }) => [
    path,
    main.dashboard.Screens?.[screenIndex]?.Name,
  ]);

/** The export's other files, after an edit and with every picture made again. */
const exported = (dashboardPackage: DashboardPackage) =>
  withPreviewPictures(
    dashboardPackage,
    previewPictures(dashboardPackage.main).map(({ path }) => at(path)),
  ).otherFiles.map(({ path }) => path);

const untouched = ['Dash.djson.carclasses', 'Dash 2.djson.00.png', 'images/Dash.png'];

describe('previewPictures', () => {
  it('is one of the first in-game screen and one of each screen by its place', () => {
    expect(pictures(dashboard)).toEqual([
      ['Dash.djson.png', 'Race'],
      ['Dash.djson.00.png', 'Garage'],
      ['Dash.djson.01.png', 'Race'],
      ['Dash.djson.02.png', 'Pit'],
    ]);
  });

  it('follows screens that are added, duplicated and moved', () => {
    const added = addScreen(dashboard, 'Dash.djson', 'a').dashboardPackage;
    expect(pictures(added).at(-1)).toEqual(['Dash.djson.03.png', 'Screen 4']);
    expect(exported(added)).toEqual([...untouched, ...pictures(added).map(([path]) => path)]);

    const duplicated = duplicateScreen(dashboard, 'Dash.djson', 0, 'b').dashboardPackage;
    expect(pictures(duplicated).map(([, name]) => name)).toEqual([
      'Race',
      'Garage',
      'Garage 2',
      'Race',
      'Pit',
    ]);

    const moved = moveScreen(dashboard, 'Dash.djson', 2, 0).dashboardPackage;
    expect(pictures(moved)).toEqual([
      ['Dash.djson.png', 'Race'],
      ['Dash.djson.00.png', 'Pit'],
      ['Dash.djson.01.png', 'Garage'],
      ['Dash.djson.02.png', 'Race'],
    ]);
  });

  it('leaves no picture without a screen after one is deleted', () => {
    const deleted = deleteScreen(dashboard, 'Dash.djson', 1).dashboardPackage;
    expect(pictures(deleted)).toEqual([
      ['Dash.djson.png', 'Garage'],
      ['Dash.djson.00.png', 'Garage'],
      ['Dash.djson.01.png', 'Pit'],
    ]);
    expect(exported(deleted)).toEqual([
      ...untouched,
      'Dash.djson.png',
      'Dash.djson.00.png',
      'Dash.djson.01.png',
    ]);
  });

  it('has none for layer screens, which keep their number', () => {
    const main = file('Dash.djson', [
      { IsBackgroundLayer: true },
      { Name: 'Main' },
      { IsForegroundLayer: true },
      { IsOverlayLayer: true },
      { Name: 'Last', InGameScreen: true },
    ]);
    expect(pictures({ ...dashboard, main })).toEqual([
      ['Dash.djson.png', 'Last'],
      ['Dash.djson.01.png', 'Main'],
      ['Dash.djson.04.png', 'Last'],
    ]);
  });

  it('has none for a dashboard without screens', () => {
    expect(previewPictures(file('Dash.djson', []))).toEqual([]);
  });
});

describe('withPreviewPictures', () => {
  it('drops a picture that was not made, a JPG one and those of widgets', () => {
    const otherFiles = [
      ...dashboard.otherFiles,
      ...['dash.djson.jpg', 'Dial.djson.png', 'Dial.djson.00.png'].map(at),
    ];
    const made = withPreviewPictures({ ...dashboard, otherFiles }, [at('Dash.djson.00.png')]);
    expect(made.otherFiles.map(({ path }) => path)).toEqual([...untouched, 'Dash.djson.00.png']);
  });
});

describe('pictures of a widget', () => {
  const otherFiles = [...dashboard.otherFiles, at('Dial.djson.png'), at('Dial.djson.00.png')];
  const own = ['Dash.djson.png', 'Dash.djson.00.png', 'Dash.djson.01.png', 'Dash.djson.02.png'];
  const opened = { ...dashboard, otherFiles };

  it.each([
    ['renamed', renameWidget(opened, 'Dial.djson', 'Clock').dashboardPackage],
    ['duplicated', duplicateWidget(opened, 'Dial.djson').dashboardPackage],
    ['deleted', deleteWidget(opened, 'Dial.djson')],
  ])('are not exported once it is %s', (_, edited) => {
    expect(exported(edited)).toEqual([...untouched, ...own]);
  });
});

describe('pictureSize', () => {
  // As SimHub's own pictures of public dashboards: docs/format/package.md.
  it.each([
    [1024, 768, 300, 400, 300],
    [1024, 768, 100, 133, 100],
    [1280, 720, 100, 178, 100],
    [970, 413, 300, 705, 300],
    [349, 104, 300, 349, 104],
    [349, 104, 100, 336, 100],
    [160, 100, 300, 160, 100],
  ])('scales %i × %i down to at most %i high', (width, height, maxHeight, w, h) => {
    expect(pictureSize({ width, height }, maxHeight)).toEqual({ width: w, height: h });
  });

  it('is never empty', () => {
    expect(pictureSize({ width: 1, height: 4000 }, 100)).toEqual({ width: 1, height: 100 });
  });
});
