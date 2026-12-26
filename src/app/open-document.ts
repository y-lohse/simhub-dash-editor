import type { DashboardPackage } from '../model/dashboard';
import { withNeededImages } from '../model/edit-images';
import { NO_GUIDES, type Guides } from './guides';
import { changedTo, startHistory, type Gesture, type History } from './history';
import type { RestoreResult } from './stored-dashboard';
import { newTestState, type TestState } from './test-state';

/** The open dashboard: `history` changes with every edit, `id` only when one is opened. */
export interface OpenDocument {
  readonly id: number;
  readonly history: History;
  /** What import reported. */
  readonly warnings: readonly string[];
  /** The version last exported or opened; null for a new or restored one that is not exported. */
  readonly exported: DashboardPackage | null;
  /** The version that the preview pictures in its files show; null when they show an earlier one. */
  readonly pictured: DashboardPackage | null;
  readonly testState: TestState;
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

/** The document after `exported` was downloaded. */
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
