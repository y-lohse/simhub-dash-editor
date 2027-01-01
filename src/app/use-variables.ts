// The Variables tab: which variable is selected, what the list shows and what the user does with
// the variables.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computedValue, type VariableProblem } from '../live/dashboard-variables';
import type { LiveState } from '../live/live-state';
import type { DashboardFile, DashboardPackage, DashboardVariable } from '../model/dashboard';
import {
  addVariable,
  deleteVariable,
  moveVariable,
  setVariableExpression,
  setVariableFlag,
  type VariableFlag,
} from '../model/edit-variables';
import { fileIdentity } from '../model/file-identity';
import { renameVariable } from '../model/rename-variable';
import { indexOfVariable, variableIdentity } from '../model/variable-identity';
import type { Gesture } from './history';
import { shownResult, type ShownResult } from './item-inspection';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';
import type { OnEdit } from './use-setting-edit';
import { formatVariableValue, variableReasons } from './variable-display';
import type { VariableRow } from './VariableList';
import { renameNotice } from './rename-notice';

export interface SelectedVariable {
  readonly fileName: string;
  readonly identity: string;
  readonly index: number;
  readonly variable: DashboardVariable;
  /** The file's variables. */
  readonly variables: readonly DashboardVariable[];
  /** Its live value; null when it never computed. */
  readonly result: ShownResult | null;
  /** Whether that value is the dashboard's, passed to a widget, and not the formula's. */
  readonly passed: boolean;
  readonly problems: readonly string[];
  readonly formulaOpen: boolean;
  /** Whether the formula was asked for, rather than shown with the variable. */
  readonly focusFormula: boolean;
  /** Counts the requests to type in the name field; 0 before any. */
  readonly focusName: number;
}

export interface VariableActions {
  readonly add: () => void;
  readonly select: (identity: string) => void;
  /** Selects the variable and puts the cursor in its name. */
  readonly startRename: (identity: string) => void;
  readonly rename: (identity: string, name: string) => void;
  readonly remove: (identity: string) => void;
  readonly move: (identity: string, to: number) => void;
  readonly setFlag: (identity: string, flag: VariableFlag, on: boolean) => void;
  /** Writes the selected variable's formula. */
  readonly write: (text: string, gesture?: Gesture) => void;
  /** ƒ: opens the formula, or closes it when it is open. */
  readonly toggleFormula: () => void;
  readonly closeFormula: () => void;
}

interface Selection {
  /** The file, as `fileIdentity` gives it. */
  readonly file: string;
  readonly identity: string;
  /** Every change typed in one opening of the formula is one undo step. */
  readonly gesture: Gesture;
  readonly formulaOpen: boolean;
  readonly focusFormula: boolean;
  readonly focusName: number;
}

interface Options {
  dashboardPackage: DashboardPackage;
  /** The file of the screen shown, whose variables the tab lists. */
  file: DashboardFile | undefined;
  /** The problems of the shown file's variables in the live frame. */
  problems: readonly VariableProblem[];
  /** Whether items are selected, which leaves the variable. */
  itemsSelected: boolean;
  clearItems: () => void;
  /** A variable was selected: its settings are to be seen. */
  onSelected: () => void;
  onEdit: OnEdit;
}

interface SampledResult extends ShownResult {
  readonly passed: boolean;
}

interface Sampled {
  /** The values as text, by identity. */
  readonly values: Readonly<Record<string, string>>;
  /** The selected variable's value, to say its type. */
  readonly results: Readonly<Record<string, SampledResult>>;
}

const NONE: readonly DashboardVariable[] = [];
const NOTHING_SAMPLED: Sampled = { values: {}, results: {} };

export function useVariables({
  dashboardPackage,
  file,
  problems: fileProblems,
  itemsSelected,
  clearItems,
  onSelected,
  onEdit,
}: Options) {
  const fileName = file?.fileName ?? '';
  const variables = file?.dashboard.Variables?.DashboardVariables ?? NONE;
  const [selection, setSelection] = useState<Selection | null>(null);
  const identityOfFile = file === undefined ? '' : fileIdentity(file);
  if (selection !== null && (itemsSelected || selection.file !== identityOfFile)) {
    setSelection(null);
  }
  // Shown until the next action, edit or undo.
  const [notice, setNotice] = useState<{ version: DashboardPackage; text: string } | null>(null);

  const [sampled, setSampled] = useState<Sampled>(NOTHING_SAMPLED);
  // Read by the live loop's sample, so that an edit doesn't restart it.
  const current = useRef(file);
  useEffect(() => {
    current.current = file;
  }, [file]);
  const sample = useCallback((state: LiveState) => {
    const shown = current.current;
    if (shown === undefined) return;
    const values: Record<string, string> = {};
    const results: Record<string, SampledResult> = {};
    (shown.dashboard.Variables?.DashboardVariables ?? []).forEach((variable, index) => {
      const computed = computedValue(state, shown, index);
      if (computed === undefined) return;
      const identity = variableIdentity(variable, index);
      values[identity] = formatVariableValue(computed.value);
      const { value: result, failure } = computed;
      results[identity] = {
        ...shownResult({ result, value: undefined, problems: [], failure }),
        passed: computed.passed === true,
      };
    });
    const next = { values, results };
    setSampled((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
  }, []);

  const rows = useMemo(
    (): VariableRow[] =>
      variables.map((variable, index) => {
        const identity = variableIdentity(variable, index);
        return {
          identity,
          name: variable.VariableName ?? '',
          value: sampled.values[identity] ?? '',
          // The frame may still be of another file.
          problems: variableReasons(fileProblems, fileName, variable.VariableName ?? ''),
        };
      }),
    [fileName, variables, fileProblems, sampled],
  );

  const commit = useCallback(
    (after: DashboardPackage) => {
      // Worked out once, as React may apply an edit twice and both must give the same identities.
      onEdit((latest) => (latest === dashboardPackage ? after : latest));
      setNotice(null);
    },
    [dashboardPackage, onEdit],
  );
  const choose = useCallback(
    (identity: string, rename: boolean) => {
      clearItems();
      setSelection((previous) => ({
        file: identityOfFile,
        identity,
        gesture: Symbol(),
        formulaOpen: true,
        focusFormula: false,
        focusName: rename ? (previous?.focusName ?? 0) + 1 : 0,
      }));
      onSelected();
    },
    [clearItems, identityOfFile, onSelected],
  );

  const actions = useMemo(
    (): VariableActions => ({
      add: () => {
        const added = addVariable(dashboardPackage, fileName);
        commit(added.dashboardPackage);
        choose(added.identity, true);
      },
      select: (identity) => {
        choose(identity, false);
      },
      startRename: (identity) => {
        choose(identity, true);
      },
      rename: (identity, name) => {
        const renamed = renameVariable(dashboardPackage, fileName, identity, name);
        const after = renamed.dashboardPackage;
        if (after === dashboardPackage) return;
        const old = variables[indexOfVariable(variables, identity)]?.VariableName ?? '';
        commit(after);
        const text = renameNotice(old, name, renamed);
        if (text !== null) setNotice({ version: after, text });
      },
      remove: (identity) => {
        commit(deleteVariable(dashboardPackage, fileName, identity));
      },
      move: (identity, to) => {
        const after = moveVariable(dashboardPackage, fileName, identity, to);
        if (after !== dashboardPackage) commit(after);
      },
      setFlag: (identity, flag, on) => {
        commit(setVariableFlag(dashboardPackage, fileName, identity, flag, on));
      },
      write: (text, gesture) => {
        if (selection === null) return;
        const { identity } = selection;
        onEdit(
          (latest) => setVariableExpression(latest, fileName, identity, text),
          gesture ?? selection.gesture,
        );
      },
      toggleFormula: () => {
        setSelection((previous) => {
          if (previous === null) return previous;
          return previous.formulaOpen
            ? { ...previous, formulaOpen: false }
            : { ...previous, gesture: Symbol(), formulaOpen: true, focusFormula: true };
        });
      },
      closeFormula: () => {
        setSelection((previous) =>
          previous === null ? previous : { ...previous, formulaOpen: false },
        );
      },
    }),
    [dashboardPackage, fileName, variables, selection, commit, choose, onEdit],
  );

  useKeyDown(
    (event) => {
      if (selection === null || event.key !== 'Escape') return;
      if (event.defaultPrevented || isTextField(event.target)) return;
      // Its own Esc closes it.
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      // As for the items: the key does one thing.
      event.preventDefault();
      setSelection(null);
    },
    { capture: true },
  );

  const selected = useMemo((): SelectedVariable | null => {
    if (selection === null) return null;
    const index = indexOfVariable(variables, selection.identity);
    const variable = variables[index];
    // Deleted: undo brings it back.
    if (variable === undefined) return null;
    const problems = variableReasons(fileProblems, fileName, variable.VariableName ?? '');
    const computed = sampled.results[selection.identity];
    const result =
      computed === undefined
        ? null
        : problems.length === 0
          ? computed
          : // A formula that failed leaves the value it had.
            { ...computed, result: null, type: null, value: computed.result, problems };
    const { identity, formulaOpen, focusFormula, focusName } = selection;
    return {
      fileName,
      identity,
      index,
      variable,
      variables,
      result,
      // The last sample may be from before the box was cleared.
      passed:
        computed?.passed === true &&
        variable.OverrideWithParentDashboardVariableWhenAvailable === true,
      problems,
      formulaOpen,
      focusFormula,
      focusName,
    };
  }, [selection, fileName, variables, fileProblems, sampled]);

  return {
    fileName,
    rows,
    selected,
    actions,
    sample,
    notice: notice?.version === dashboardPackage ? notice.text : null,
    dismiss: useCallback(() => {
      setNotice(null);
    }, []),
  };
}
