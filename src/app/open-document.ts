import type { DashboardPackage } from '../model/dashboard';

/** The open dashboard: `dashboardPackage` changes with every edit, `id` only when one is opened. */
export interface OpenDocument {
  readonly id: number;
  readonly dashboardPackage: DashboardPackage;
  /** What import reported. */
  readonly warnings: readonly string[];
}

/** One change of the open dashboard: the edited copy, or the same package for no change. */
export type Edit = (dashboardPackage: DashboardPackage) => DashboardPackage;

/**
 * The document after an `edit` made in the one opened as `id`; `document` itself when the edit
 * changes nothing or another dashboard was opened meanwhile.
 */
export function editDocument(
  document: OpenDocument | null,
  id: number,
  edit: Edit,
): OpenDocument | null {
  if (document?.id !== id) return document;
  const dashboardPackage = edit(document.dashboardPackage);
  return dashboardPackage === document.dashboardPackage
    ? document
    : { ...document, dashboardPackage };
}
