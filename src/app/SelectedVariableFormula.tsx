import { useCallback } from 'react';
import { FormulaEditor } from './FormulaEditor';
import { JAVASCRIPT_FORMULA, UNKNOWN_FORMULA } from './SelectedFormula';
import type { InputUse } from '../model/input-finder';
import type { TestState } from './test-state';
import type { SetValues } from './test-values';
import type { SelectedVariable, VariableActions } from './use-variables';
import { PASSED_NOTE } from './variable-display';
import { variableMode } from './variable-mode';

interface Props {
  selected: SelectedVariable;
  actions: VariableActions;
  dashboardInputs: readonly InputUse[];
  /** The names a formula of the variable's file can read as `[variable.…]`. */
  variableNames: readonly string[];
  values: SetValues;
  onTestStateChange: (change: Partial<TestState>) => void;
}

/** The formula editor on the selected variable's formula. */
export function SelectedVariableFormula({
  selected,
  actions,
  dashboardInputs,
  variableNames,
  values,
  onTestStateChange,
}: Props) {
  const onValuesChange = useCallback(
    (setValues: SetValues) => {
      onTestStateChange({ setValues });
    },
    [onTestStateChange],
  );
  const { fileName, identity, variable, variables } = selected;
  const mode = variableMode(variable);
  const locked =
    mode === 'JavaScript (unsupported)'
      ? JAVASCRIPT_FORMULA
      : mode === 'unknown'
        ? UNKNOWN_FORMULA
        : null;
  return (
    <FormulaEditor
      formulaKey={`variable:${fileName}/${identity}`}
      variables={variables}
      dashboardInputs={dashboardInputs}
      title={`${variable.VariableName ?? ''} · Variable`}
      mode={mode}
      text={variable.ValueExpression?.Expression ?? ''}
      locked={locked}
      variableNames={variableNames}
      reveal={null}
      autoFocus={selected.focusFormula}
      colourSetting={false}
      onChange={actions.write}
      onRemove={null}
      onClose={actions.closeFormula}
      result={selected.result}
      resultNote={selected.passed ? PASSED_NOTE : null}
      notComputed={selected.problems.join('\n') || 'Not computed yet.'}
      values={values}
      onValuesChange={onValuesChange}
    />
  );
}
