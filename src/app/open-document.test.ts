import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { asNewScreen, screenIdentity } from '../model/screen-identity';
import { NOTHING_KEPT } from './editor-file';
import { deleteAllGuides, newGuide, NO_GUIDES, withGuide } from './guides';
import { startHistory, undone } from './history';
import {
  changeDocument,
  changeTestState,
  createdDocument,
  editDocument,
  editGuides,
  filePicturesAreOld,
  hasUnexportedChanges,
  markDownloaded,
  markExported,
  newDocument,
  packageForFiles,
  picturesAreCurrent,
  restoredDocument,
  savedPackage,
  withDrawnPictures,
  type OpenDocument,
} from './open-document';
import { placeOf } from './place';
import { folder } from './test-fixtures/folder';

const dashboardPackage: DashboardPackage = {
  folderName: 'Test',
  main: { fileName: 'Test.djson', dashboard: {}, metadata: null, images: null },
  widgets: [],
  fonts: [],
  otherFiles: [],
};
const document: OpenDocument = {
  ...newDocument(3, {
    dashboardPackage,
    guides: NO_GUIDES,
    keptData: NOTHING_KEPT,
    warnings: ['imported'],
  }),
  history: startHistory(dashboardPackage, NO_GUIDES),
};
const change = () => ({ ...dashboardPackage, folderName: 'Changed' });

it('deletes all guides of the shown screen only in one undo step', () => {
  const guides = { a: [newGuide('x', 10), newGuide('y', 20)], b: [newGuide('x', 10)] };
  const opened = { ...document, history: startHistory(dashboardPackage, guides) };
  const cleared = editGuides(opened, 3, deleteAllGuides('a')) ?? opened;
  expect(cleared.history.present.guides).toEqual({ a: [], b: guides.b });
  expect(undone(cleared.history).present).toBe(opened.history.present);
  expect(editGuides(cleared, 3, deleteAllGuides('a'))).toBe(cleared);
});

describe('hasUnexportedChanges', () => {
  const edited = editDocument(document, 3, change) ?? document;

  it('is false for a dashboard just opened and true after an edit', () => {
    expect(hasUnexportedChanges(document)).toBe(false);
    expect(hasUnexportedChanges(edited)).toBe(true);
  });

  it('is false again after exporting, and after undoing back to the exported version', () => {
    const exported = markExported(edited, 3, edited.history.present.dashboardPackage) ?? edited;
    expect(hasUnexportedChanges(exported)).toBe(false);
    expect(hasUnexportedChanges(changeDocument(exported, 3, undone) ?? exported)).toBe(true);
    expect(hasUnexportedChanges(changeDocument(edited, 3, undone) ?? edited)).toBe(false);
  });

  it('stays true after a download when the dashboard has a folder or file', () => {
    const place = { place: placeOf(folder), known: [], planned: [], originals: new Map() };
    const kept = { ...edited, place };
    const exported = savedPackage(kept);
    expect(markDownloaded(kept, 3, exported)).toBe(kept);
    expect(hasUnexportedChanges(markDownloaded(edited, 3, exported) ?? edited)).toBe(false);
  });

  it('is not changed by test values', () => {
    const tested = changeTestState(document, 3, { field: [] }) ?? document;
    expect(tested.testState.field).toEqual([]);
    expect(hasUnexportedChanges(tested)).toBe(false);
  });

  it('is true after placing a guide, until that is undone or exported', () => {
    const Screens = [asNewScreen({ ScreenId: 'a' })];
    const main = { ...dashboardPackage.main, dashboard: { Screens } };
    const opened = {
      ...document,
      ...newDocument(3, {
        dashboardPackage: { ...dashboardPackage, main },
        guides: NO_GUIDES,
        keptData: NOTHING_KEPT,
        warnings: [],
      }),
    };
    const screen = screenIdentity(Screens[0], 0);
    const guided =
      editGuides(opened, 3, (guides) => withGuide(guides, screen, newGuide('x', 5))) ?? opened;
    expect(guided.history.present.dashboardPackage).toBe(opened.history.present.dashboardPackage);
    expect(hasUnexportedChanges(guided)).toBe(true);
    const exported = markExported(guided, 3, savedPackage(guided)) ?? guided;
    expect(hasUnexportedChanges(exported)).toBe(false);
    const back = changeDocument(guided, 3, undone) ?? guided;
    expect(back.history.present).toBe(opened.history.present);
    expect(hasUnexportedChanges(back)).toBe(false);
    expect(editGuides(opened, 2, () => ({ '#1': [] }))).toBe(opened);
  });

  it('ignores the export and test values of a dashboard that is no longer open', () => {
    expect(markExported(edited, 2, edited.history.present.dashboardPackage)).toBe(edited);
    expect(changeTestState(edited, 2, { field: [] })).toBe(edited);
  });
});

describe('picturesAreCurrent', () => {
  const edited = editDocument(document, 3, change) ?? document;

  it('is true as opened, whatever is tested, and after undoing back to that', () => {
    expect(picturesAreCurrent(document)).toBe(true);
    const tested = changeTestState(document, 3, { field: [] }) ?? edited;
    expect(picturesAreCurrent(tested)).toBe(true);
    expect(picturesAreCurrent(edited)).toBe(false);
    expect(picturesAreCurrent(changeDocument(edited, 3, undone) ?? edited)).toBe(true);
  });

  it('is not changed by guides, which no picture shows', () => {
    const guided =
      editGuides(document, 3, (guides) => withGuide(guides, '#1', newGuide('x', 5))) ?? document;
    expect(guided.history).not.toBe(document.history);
    expect(picturesAreCurrent(guided)).toBe(true);
  });

  it('stays false once the change is exported, as the files keep their pictures', () => {
    const exported = markExported(edited, 3, edited.history.present.dashboardPackage) ?? document;
    expect(hasUnexportedChanges(exported)).toBe(false);
    expect(picturesAreCurrent(exported)).toBe(false);
  });

  it('keeps the last pictures on disk until the next ones are drawn, but not after undo', () => {
    const files = [{ path: 'Test.djson.png', bytes: new Uint8Array([1]) }];
    const drawn =
      withDrawnPictures(edited, 3, edited.history.present.dashboardPackage, files) ?? edited;
    expect(filePicturesAreOld(drawn)).toBe(false);
    const next = editDocument(drawn, 3, change) ?? drawn;
    expect(filePicturesAreOld(next)).toBe(true);
    expect(packageForFiles(next).otherFiles).toEqual(files);
    expect(packageForFiles(changeDocument(drawn, 3, undone) ?? drawn)).toEqual(dashboardPackage);
  });

  it('is false for a dashboard made here, and as saved for a restored one', () => {
    expect(picturesAreCurrent(createdDocument(1, dashboardPackage))).toBe(false);
    const { testState } = document;
    const restored = {
      ok: true as const,
      dashboardPackage,
      warnings: [],
      unexported: false,
      guides: NO_GUIDES,
      keptData: NOTHING_KEPT,
      saved: dashboardPackage,
    };
    const withOld = restoredDocument({ ...restored, oldPictures: true, testState });
    expect(hasUnexportedChanges(withOld)).toBe(false);
    expect(picturesAreCurrent(withOld)).toBe(false);
    const withOwn = restoredDocument({ ...restored, oldPictures: false, testState });
    expect(picturesAreCurrent(withOwn)).toBe(true);
  });
});

describe('editDocument', () => {
  it('gives a file the image an edit comes to name, in the same step', () => {
    const bytes = new Uint8Array([1]);
    const logo = { Name: 'logo', Extension: '.png' };
    const widget = { fileName: 'Widget.djson', dashboard: {}, metadata: null, images: null };
    const before: DashboardPackage = {
      ...dashboardPackage,
      main: {
        ...dashboardPackage.main,
        dashboard: { Images: [logo] },
        images: [{ path: 'logo.png', bytes }],
      },
      widgets: [widget],
    };
    const opened = { ...document, history: startHistory(before, NO_GUIDES) };
    const after = editDocument(opened, 3, (current) => ({
      ...current,
      widgets: [{ ...widget, dashboard: { Screens: [{ Background: 'logo' }] } }],
    }));
    expect(after?.history.present.dashboardPackage.widgets[0]?.images).toEqual([
      { path: 'logo.png', bytes },
    ]);
    const back = changeDocument(after ?? opened, 3, undone);
    expect(back?.history.present.dashboardPackage).toBe(before);
  });

  it('replaces the package and stays the same document', () => {
    const edited = change();
    const after = editDocument(document, 3, () => edited);
    expect(after?.history.present.dashboardPackage).toBe(edited);
    expect(after?.id).toBe(3);
    expect(after?.history.present.source.warnings).toBe(document.history.present.source.warnings);
  });

  it('is the same object when the edit changes nothing', () => {
    expect(editDocument(document, 3, (current) => current)).toBe(document);
  });

  it('ignores an edit made in a dashboard that is no longer open', () => {
    expect(editDocument(document, 2, change)).toBe(document);
    expect(editDocument(null, 2, change)).toBeNull();
  });
});

describe('changeDocument', () => {
  it('ignores an undo in a dashboard that is no longer open', () => {
    const edited = editDocument(document, 3, change);
    expect(changeDocument(edited, 2, undone)).toBe(edited);
    const back = changeDocument(edited, 3, undone);
    expect(back?.history.present.dashboardPackage).toBe(dashboardPackage);
  });

  it('is the same object when there is nothing to undo', () => {
    expect(changeDocument(document, 3, undone)).toBe(document);
  });
});
