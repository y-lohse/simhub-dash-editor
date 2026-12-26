// Creating, opening, renaming, duplicating and deleting widget files from the screen list.
import { useCallback, useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import {
  addWidget,
  deleteWidget,
  duplicateWidget,
  renameWidget,
  widgetNameProblem,
  widgetsByFormula,
} from '../model/edit-widgets';
import { countWidgetUses } from '../model/widget-uses';
import type { DeletedWidget } from './DeleteWidgetDialog';
import { copyGuides, screenIdentities } from './guides';
import type { Gesture } from './history';
import type { NewDashboardValues } from './NewDashboardDialog';
import type { GuideEdit } from './open-document';
import type { ScreenRef } from './shown-screen';
import type { useScreenPick } from './use-screen-pick';
import type { OnEdit } from './use-setting-edit';

export interface WidgetActions {
  /** Whether the dialog for a new widget is open. */
  readonly creating: boolean;
  readonly askNew: () => void;
  readonly create: (values: NewDashboardValues) => void;
  readonly open: (fileName: string) => void;
  /** Why a widget cannot have the name; `fileName` is the one renamed, null for a new one. */
  readonly nameProblem: (name: string, fileName: string | null) => string | null;
  readonly rename: (fileName: string, name: string) => void;
  readonly duplicate: (fileName: string) => void;
  /** Deletes the widget, or asks first when items may show it. */
  readonly remove: (fileName: string) => void;
  /** The widget the question is about. */
  readonly deleting: DeletedWidget | null;
  readonly confirmDelete: () => void;
  /** Closes the dialog that is open. */
  readonly cancel: () => void;
  /** What the last action could not do as asked. */
  readonly notice: string | null;
  readonly dismiss: () => void;
}

interface Options {
  dashboardPackage: DashboardPackage;
  shown: ScreenRef;
  pick: ReturnType<typeof useScreenPick>;
  onEdit: OnEdit;
  onEditGuides: (edit: GuideEdit, gesture?: Gesture) => void;
}

export function useWidgetActions({
  dashboardPackage,
  shown,
  pick,
  onEdit,
  onEditGuides,
}: Options): WidgetActions {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<DeletedWidget | null>(null);
  // Shown until the next action, edit or undo.
  const [notice, setNotice] = useState<{ version: DashboardPackage; text: string } | null>(null);

  const apply = useCallback(
    (after: DashboardPackage, gesture?: Gesture) => {
      // Worked out once, as React may apply an edit twice and both must give the same ids.
      onEdit((current) => (current === dashboardPackage ? after : current), gesture);
      setNotice(null);
    },
    [dashboardPackage, onEdit],
  );
  // Stable between edits: the settings panel would else render with every frame.
  const nameProblem = useCallback(
    (name: string, fileName: string | null) => widgetNameProblem(dashboardPackage, name, fileName),
    [dashboardPackage],
  );
  const rename = useCallback(
    (fileName: string, name: string) => {
      const { dashboardPackage: after, byFormula } = renameWidget(dashboardPackage, fileName, name);
      if (after === dashboardPackage) return;
      apply(after);
      if (byFormula.length === 0) return;
      setNotice({
        version: after,
        text: `The widget is now called “${name}”. A formula gives the widget file of ${byFormula.join('; ')}. Check that it does not give the old name.`,
      });
    },
    [dashboardPackage, apply],
  );
  const applyAndOpen = (after: DashboardPackage, fileName: string, gesture?: Gesture) => {
    pick.showAfter(after, { fileName, screenIndex: 0 }, shown, false);
    apply(after, gesture);
  };
  const erase = (fileName: string) => {
    const after = deleteWidget(dashboardPackage, fileName);
    pick.leaveFor(after);
    apply(after);
  };

  return {
    creating,
    askNew: () => {
      setCreating(true);
    },
    create: (values) => {
      setCreating(false);
      const ids = { dashboardId: crypto.randomUUID(), screenId: crypto.randomUUID() };
      applyAndOpen(addWidget(dashboardPackage, { ...values, ...ids }), `${values.name}.djson`);
    },
    open: (fileName) => {
      if (fileName !== shown.fileName) pick.show({ fileName, screenIndex: 0 }, shown);
    },
    nameProblem,
    rename,
    duplicate: (fileName) => {
      const copy = duplicateWidget(dashboardPackage, fileName);
      const step = Symbol();
      applyAndOpen(copy.dashboardPackage, copy.fileName, step);
      const originals = screenIdentities(dashboardPackage, fileName);
      const copies = screenIdentities(copy.dashboardPackage, copy.fileName);
      onEditGuides(copyGuides(originals.map((from, i) => [from, copies[i] ?? from])), step);
    },
    remove: (fileName) => {
      const uses = countWidgetUses(dashboardPackage, fileName);
      const byFormula = widgetsByFormula(dashboardPackage).length;
      if (uses + byFormula > 0) setDeleting({ fileName, uses, byFormula });
      else erase(fileName);
    },
    deleting,
    confirmDelete: () => {
      if (deleting !== null) erase(deleting.fileName);
      setDeleting(null);
    },
    cancel: () => {
      setCreating(false);
      setDeleting(null);
    },
    notice: notice?.version === dashboardPackage ? notice.text : null,
    dismiss: () => {
      setNotice(null);
    },
  };
}
