import type { DashboardPackage, PackageFile } from '../model/dashboard';
import { withNeededImages } from '../model/edit-images';
import { withPreviewPictures } from '../model/preview-pictures';
import { fromStoredGuides, NO_GUIDES, toStoredGuides, type Guides } from './guides';
import { changedTo, startHistory, type Gesture, type History } from './history';
import type { OpenedPlace, OpenResult } from './known-files';
import type { RestoreResult } from './stored-dashboard';
import { newTestState, type TestState } from './test-state';

/** The open dashboard: `history` changes with every edit, `id` only when one is opened. */
export interface OpenDocument {
  readonly id: number;
  readonly history: History;
  /** What import reported. */
  readonly warnings: readonly string[];
  /** The version last exported, opened or saved to the user's files; null when none of them is known. */
  readonly exported: DashboardPackage | null;
  /** The version that the preview pictures in its files show; null when they show an earlier one. */
  readonly pictured: DashboardPackage | null;
  readonly testState: TestState;
  /** The user's folder or file it is saved to; null when it is kept in the browser only. */
  readonly place: OpenedPlace | null;
  /** The latest pictures made for the user's files, and the version they show. */
  readonly drawn: { readonly of: DashboardPackage; readonly files: readonly PackageFile[] } | null;
}

/** A dashboard just opened from the user's files. */
export function newDocument(
  id: number,
  dashboardPackage: DashboardPackage,
  warnings: readonly string[],
): OpenDocument {
  return {
    id,
    history: startHistory(dashboardPackage, NO_GUIDES),
    warnings,
    exported: dashboardPackage,
    pictured: dashboardPackage,
    testState: newTestState(),
    place: null,
    drawn: null,
  };
}

/** A dashboard made here, which no file of the user holds yet. */
export function createdDocument(id: number, dashboardPackage: DashboardPackage): OpenDocument {
  return { ...newDocument(id, dashboardPackage, []), exported: null, pictured: null };
}

/** The dashboard saved in the browser, as the first one of the page: `id` 0. */
export function restoredDocument(restored: RestoreResult & { ok: true }): OpenDocument {
  const { dashboardPackage, warnings, unexported, oldPictures, testState, guides } = restored;
  return {
    ...newDocument(0, dashboardPackage, warnings),
    history: startHistory(dashboardPackage, guides),
    exported: unexported ? null : dashboardPackage,
    pictured: oldPictures ? null : dashboardPackage,
    testState,
  };
}

// Undo returns the earlier package itself, so comparing objects is enough. Guides are not exported.
export function hasUnexportedChanges(document: OpenDocument): boolean {
  return document.history.present.dashboardPackage !== document.exported;
}

/** Whether the dashboard is as its preview pictures show it, so that they are exported as they are. */
export function picturesAreCurrent(document: OpenDocument): boolean {
  return document.history.present.dashboardPackage === document.pictured;
}

/** Whether the pictures in `packageForFiles` show an earlier version. */
export function filePicturesAreOld(document: OpenDocument): boolean {
  return (
    !picturesAreCurrent(document) &&
    document.drawn?.of !== document.history.present.dashboardPackage
  );
}

const forFiles = new WeakMap<object, { present: DashboardPackage; result: DashboardPackage }>();

/** The dashboard with its latest pictures; the same object while neither changes. */
export function packageForFiles(document: OpenDocument): DashboardPackage {
  const { drawn } = document;
  const { dashboardPackage: present } = document.history.present;
  if (drawn === null || picturesAreCurrent(document)) return present;
  const known = forFiles.get(drawn);
  if (known?.present === present) return known.result;
  const result = withPreviewPictures(present, drawn.files);
  forFiles.set(drawn, { present, result });
  return result;
}

export function withDrawnPictures(
  document: OpenDocument | null,
  id: number,
  of: DashboardPackage,
  files: readonly PackageFile[],
): OpenDocument | null {
  return document?.id === id ? { ...document, drawn: { of, files } } : document;
}

/** The same dashboard, read again from files that another program changed. */
export function reloadedDocument(
  id: number,
  document: OpenDocument,
  loaded: OpenResult & { ok: true },
): OpenDocument {
  const { dashboardPackage, warnings, opened } = loaded;
  const { present } = document.history;
  const guides = toStoredGuides(present.dashboardPackage, present.guides);
  return {
    ...newDocument(id, dashboardPackage, warnings),
    history: startHistory(dashboardPackage, fromStoredGuides(dashboardPackage, guides)),
    testState: document.testState,
    place: opened,
  };
}

/** The document after `exported` was downloaded or saved. */
export function markExported(
  document: OpenDocument | null,
  id: number,
  exported: DashboardPackage,
): OpenDocument | null {
  if (document?.id !== id || document.exported === exported) return document;
  return { ...document, exported };
}

export function changeTestState(
  document: OpenDocument | null,
  id: number,
  change: Partial<TestState>,
): OpenDocument | null {
  if (document?.id !== id) return document;
  return { ...document, testState: { ...document.testState, ...change } };
}

/** One change of the open dashboard: the edited copy, or the same package for no change. */
export type Edit = (dashboardPackage: DashboardPackage) => DashboardPackage;

/**
 * The document after a `change` of the history of the one opened as `id`; `document` itself when
 * nothing changes or another dashboard was opened meanwhile.
 */
export function changeDocument(
  document: OpenDocument | null,
  id: number,
  change: (history: History) => History,
): OpenDocument | null {
  if (document?.id !== id) return document;
  const history = change(document.history);
  return history === document.history ? document : { ...document, history };
}

/** As `changeDocument`, for an edit; `gesture` as in `changedTo`. */
export function editDocument(
  document: OpenDocument | null,
  id: number,
  edit: Edit,
  gesture?: Gesture,
): OpenDocument | null {
  return changeDocument(document, id, (history) => {
    const { dashboardPackage } = history.present;
    const edited = withNeededImages(dashboardPackage, edit(dashboardPackage));
    return changedTo(history, { dashboardPackage: edited }, gesture);
  });
}

/** As `Edit`, for the guides, which are undone in one order with the edits. */
export type GuideEdit = (guides: Guides) => Guides;

export function editGuides(
  document: OpenDocument | null,
  id: number,
  edit: GuideEdit,
  gesture?: Gesture,
): OpenDocument | null {
  return changeDocument(document, id, (history) =>
    changedTo(history, { guides: edit(history.present.guides) }, gesture),
  );
}
