// Turning the selected items into a widget, from the menu entry to the edit.
import { useState } from 'react';
import type { Added } from '../model/copy-items';
import type { DashboardPackage, Item } from '../model/dashboard';
import { selectionToWidget, selectionWidgetNameProblem } from '../model/selection-to-widget';
import type { ShownItems } from './grouping';
import type { ItemMenuEntry } from './ItemMenu';
import { movableByLock } from './list-move';
import type { ScreenRef } from './shown-screen';
import { widgetPlan, type WidgetPlan } from './widget-plan';

/** The dialog that asks for the widget's name. */
export interface WidgetFromItems {
  readonly plan: WidgetPlan | null;
  readonly nameProblemOf: (name: string) => string | null;
  readonly onCancel: () => void;
  readonly onCreate: (name: string) => void;
}

interface Options {
  dashboardPackage: DashboardPackage;
  items: readonly Item[];
  paths: readonly string[];
  drawn: () => ShownItems;
  /** Makes the edit, and selects what it added. */
  add: (screen: ScreenRef, added: Added) => void;
  tell: (text: string | null) => void;
}

export function useWidgetFromItems({ dashboardPackage, items, paths, drawn, add, tell }: Options): {
  entry: ItemMenuEntry;
  dialog: WidgetFromItems;
} {
  const [asked, setAsked] = useState<WidgetPlan | null>(null);
  // Places and formulas of another version would be wrong in this one.
  const plan = asked?.dashboardPackage === dashboardPackage ? asked : null;
  return {
    entry: {
      label: 'Turn into a widget…',
      shortcut: '',
      disabled: movableByLock(items, paths).length === 0,
      run: () => {
        const shown = drawn();
        tell(null);
        if (!shown.current) return;
        const planned = widgetPlan(dashboardPackage, shown, paths);
        if ('refusal' in planned) tell(planned.refusal);
        else setAsked(planned);
      },
    },
    dialog: {
      plan,
      nameProblemOf: (name) => selectionWidgetNameProblem(dashboardPackage, name),
      onCancel: () => {
        setAsked(null);
      },
      onCreate: (name) => {
        setAsked(null);
        if (plan === null) return;
        const { screen } = plan.selection;
        add(screen, selectionToWidget(dashboardPackage, plan.selection, name));
      },
    },
  };
}
