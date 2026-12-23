import type { DashboardPackage } from '../model/dashboard';
import { changedTo, type Gesture, type History } from './history';

/** The open dashboard: `history` changes with every edit, `id` only when one is opened. */
export interface OpenDocument {
  readonly id: number;
  readonly history: History;
  /** What import reported. */
  readonly warnings: readonly string[];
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
  return changeDocument(document, id, (history) =>
    changedTo(history, edit(history.present), gesture),
  );
}
