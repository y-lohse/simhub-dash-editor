// Creating, renaming, duplicating and deleting widget files: docs/decisions/0026-managing-widgets.md.
import type { Edited, Fields, Refusal } from '../model/change-data';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import {
  addWidget,
  deleteWidget,
  duplicateWidget,
  renameWidget,
  widgetNameProblem,
  widgetRenameNotice,
} from '../model/edit-widgets';
import { DASHBOARD_SIZE_RULE, parseDashboardSize } from '../model/new-dashboard';
import { widgetUses, widgetUsesNotice } from '../model/widget-uses';
import { copyFileGuides, type Guides } from './guides';

export type EditedFile = Edited & { guides?: Guides };

export function newSize(
  width: unknown,
  height: unknown,
): { width: number; height: number } | Refusal {
  return typeof width === 'number' &&
    typeof height === 'number' &&
    parseDashboardSize(String(width)) !== null &&
    parseDashboardSize(String(height)) !== null
    ? { width, height }
    : { error: `Width and height: ${DASHBOARD_SIZE_RULE}.` };
}

export function changeWidget(
  pkg: DashboardPackage,
  target: DashboardFile,
  { op, name, width, height }: Fields,
  guides: Guides,
): EditedFile | Refusal {
  const { fileName } = target;
  if (op === 'addWidget') {
    if (typeof name !== 'string') return { error: 'Give the new widget a name, without .djson.' };
    const error = widgetNameProblem(pkg, name, null);
    if (error) return { error };
    const size = newSize(width, height);
    if ('error' in size) return size;
    const ids = { dashboardId: crypto.randomUUID(), screenId: crypto.randomUUID() };
    return { dashboardPackage: addWidget(pkg, { name, ...size, ...ids }) };
  }
  if (target === pkg.main) return { error: 'Give a widget file, including .djson.' };
  if (op === 'deleteWidget') {
    const notice = widgetUsesNotice(widgetUses(pkg, fileName));
    return {
      dashboardPackage: deleteWidget(pkg, fileName),
      warnings: notice === '' ? [] : [`${fileName} is deleted. ${notice}`],
    };
  }
  if (op === 'duplicateWidget') {
    const copy = duplicateWidget(pkg, fileName);
    const copied = {
      ...copy,
      guides: copyFileGuides(pkg, fileName, copy.dashboardPackage, copy.fileName)(guides),
    };
    if (typeof name !== 'string') return copied;
    const error = widgetNameProblem(copy.dashboardPackage, name, copy.fileName);
    if (error) return { error };
    // No item names the copy yet, and a formula cannot give the name it had for a moment.
    const { dashboardPackage } = renameWidget(copy.dashboardPackage, copy.fileName, name);
    return { ...copied, dashboardPackage };
  }
  if (typeof name !== 'string') return { error: 'Give the widget a new name, without .djson.' };
  const error = widgetNameProblem(pkg, name, fileName);
  if (error) return { error };
  const { dashboardPackage, byFormula } = renameWidget(pkg, fileName, name);
  return {
    dashboardPackage,
    warnings: byFormula.length ? [widgetRenameNotice(name, byFormula)] : [],
  };
}
