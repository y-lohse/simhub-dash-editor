import type { DashboardPackage, PackageFile } from '../model/dashboard';
import { withNeededImages } from '../model/edit-images';
import { withPreviewPictures } from '../model/preview-pictures';
import { NOTHING_KEPT, withEditorFile, type LoadedDashboard } from './editor-file';
import { fromStoredGuides, NO_GUIDES, toStoredGuides, type Guides } from './guides';
import {
  changedTo,
  startHistory,
  type Gesture,
  type History,
  type Source,
  type Version,
} from './history';
import type { OpenedPlace, OpenResult } from './known-files';
import type { RestoreResult } from './stored-dashboard';
import { newTestState, type TestState } from './test-state';

/** The open dashboard: `history` changes with every edit, `id` only when one is opened. */
export interface OpenDocument {
  readonly id: number;
  readonly history: History;
  /** The `savedPackage` last exported, opened or saved to the user's files; null when none is known. */
  readonly exported: DashboardPackage | null;
  readonly testState: TestState;
  /** The user's folder or file it is saved to; null when it is kept in the browser only. */
  readonly place: OpenedPlace | null;
  /** The latest pictures made for the user's files, and the version they show. */
  readonly drawn: ReadonlyMap<
    Source,
    { readonly of: DashboardPackage; readonly files: readonly PackageFile[] }
  >;
}

type Loaded = LoadedDashboard & { opened?: OpenedPlace | null };

function sourceOf(
  { warnings, keptData, opened }: Loaded,
  pictured: DashboardPackage | null,
): Source {
  return { warnings, keptData, pictured, originals: opened?.originals ?? new Map() };
}

/** A dashboard just opened from the user's files. */
export function newDocument(
  id: number,
  loaded: Loaded,
  pictured: DashboardPackage | null = loaded.dashboardPackage,
): OpenDocument {
  const history = startHistory(loaded.dashboardPackage, loaded.guides, sourceOf(loaded, pictured));
  return {
    id,
    history,
    exported: savedPackage({ history }),
    testState: newTestState(),
    place: loaded.opened ?? null,
    drawn: new Map(),
  };
}

/** A dashboard made here, which no file of the user holds yet. */
export function createdDocument(id: number, dashboardPackage: DashboardPackage): OpenDocument {
  const made = { dashboardPackage, guides: NO_GUIDES, keptData: NOTHING_KEPT, warnings: [] };
  return { ...newDocument(id, made, null), exported: null };
}

/** The dashboard saved in the browser, as the first one of the page: `id` 0. */
export function restoredDocument(restored: RestoreResult & { ok: true }): OpenDocument {
  const document = newDocument(
    0,
    restored,
    restored.oldPictures ? null : restored.dashboardPackage,
  );
  return {
    ...document,
    exported: restored.unexported ? null : document.exported,
    testState: restored.testState,
  };
}

const withFile = new WeakMap<Version, DashboardPackage>();

/**
 * The dashboard with the editor's own file, as it is saved and exported; the same object for the
 * same version, and the dashboard itself when there is nothing for that file.
 */
export function savedPackage({
  history: { present },
}: Pick<OpenDocument, 'history'>): DashboardPackage {
  const known = withFile.get(present);
  if (known !== undefined) return known;
  const result = withEditorFile(present.dashboardPackage, present.guides, present.source.keptData);
  withFile.set(present, result);
  return result;
}

// Undo returns the earlier version itself, so comparing objects is enough.
export function hasUnexportedChanges(document: OpenDocument): boolean {
  return savedPackage(document) !== document.exported;
}

/** Whether the dashboard is as its preview pictures show it, so that they are exported as they are. */
export function picturesAreCurrent(document: OpenDocument): boolean {
  const { dashboardPackage, source } = document.history.present;
  return dashboardPackage === source.pictured;
}

/** Whether the pictures in `packageForFiles` show an earlier version. */
export function filePicturesAreOld(document: OpenDocument): boolean {
  const { dashboardPackage, source } = document.history.present;
  return !picturesAreCurrent(document) && document.drawn.get(source)?.of !== dashboardPackage;
}

const forFiles = new WeakMap<object, { present: DashboardPackage; result: DashboardPackage }>();

/** `savedPackage` with its latest pictures; the same object while neither changes. */
export function packageForFiles(document: OpenDocument): DashboardPackage {
  const drawn = document.drawn.get(document.history.present.source);
  const present = savedPackage(document);
  if (drawn === undefined || picturesAreCurrent(document)) return present;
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
  if (document?.id !== id) return document;
  const drawn = new Map(document.drawn).set(document.history.present.source, { of, files });
  return { ...document, drawn };
}

/**
 * The same dashboard, read again from files that another program changed. Guides that the editor's
 * file cannot hold, as it cannot be read, stay.
 */
export function reloadedDocument(
  id: number,
  document: OpenDocument,
  loaded: OpenResult & { ok: true },
): OpenDocument {
  const { present } = document.history;
  const guides =
    loaded.keptData === null
      ? fromStoredGuides(
          loaded.dashboardPackage,
          toStoredGuides(present.dashboardPackage, present.guides),
        )
      : loaded.guides;
  const source = sourceOf(loaded, loaded.dashboardPackage);
  const history = changedTo(document.history, {
    dashboardPackage: loaded.dashboardPackage,
    guides,
    source,
  });
  return { ...document, id, history, exported: savedPackage({ history }), place: loaded.opened };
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

/**
 * The document after `exported` was downloaded. A download does not bring the user's folder or file
 * up to date, so for a dashboard with one it changes nothing.
 */
export function markDownloaded(
  document: OpenDocument | null,
  id: number,
  exported: DashboardPackage,
): OpenDocument | null {
  return document?.place != null ? document : markExported(document, id, exported);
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
