import { useCallback, useMemo } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import { readableVariables, type InputUse } from '../model/input-finder';
import { FormulaEditor } from './FormulaEditor';
import { screenLabel } from './ScreenList';
import { screenFormulaName } from './ScreenSettingsPanel';
import { JAVASCRIPT_FORMULA, UNKNOWN_FORMULA } from './SelectedFormula';
import type { TestState } from './test-state';
import type { SetValues } from './test-values';
import type { InspectedScreen, ScreenSettingsActions } from './use-screen-settings';
import { formulaMode } from './variable-mode';

interface Props {
  dashboardPackage: DashboardPackage;
  inspected: InspectedScreen;
  actions: ScreenSettingsActions;
  dashboardInputs: readonly InputUse[];
  values: SetValues;
  onTestStateChange: (change: Partial<TestState>) => void;
}

/** The formula editor on the screen's formula that is open; nothing without one. */
export function SelectedScreenFormula({
  dashboardPackage,
  inspected,
  actions,
  dashboardInputs,
  values,
  onTestStateChange,
}: Props) {
  const onValuesChange = useCallback(
    (setValues: SetValues) => {
      onTestStateChange({ setValues });
    },
    [onTestStateChange],
  );
  const { file, screen, screenIndex, identity, formula, status } = inspected;
  const variableNames = useMemo(
    () => readableVariables(dashboardPackage, file.fileName),
    [dashboardPackage, file.fileName],
  );
  if (formula === null) return null;
  const written = screen[formula];
  const text = written?.Expression ?? '';
  const mode = formulaMode(written);
  const locked =
    mode === 'JavaScript (unsupported)'
      ? JAVASCRIPT_FORMULA
      : mode === 'unknown'
        ? UNKNOWN_FORMULA
        : null;
  const value = formula === 'ScreenEnabledExpression' ? status?.enabled : status?.trigger;
  return (
    <FormulaEditor
      formulaKey={`screen:${file.fileName}/${identity}/${formula}`}
      variables={file.dashboard.Variables?.DashboardVariables ?? []}
      dashboardInputs={dashboardInputs}
      title={`${screenLabel(screen.Name, screenIndex)} · ${screenFormulaName(formula)}`}
      mode={mode}
      text={text}
      locked={locked}
      variableNames={variableNames}
      reveal={null}
      autoFocus
      colourSetting={false}
      onChange={actions.write}
      onRemove={text === '' || locked !== null ? null : actions.removeFormula}
      onClose={actions.closeFormula}
      result={value?.shown ?? null}
      notComputed={text.trim() === '' ? 'There is no formula yet. Type one.' : 'Not computed yet.'}
      values={values}
      onValuesChange={onValuesChange}
    />
  );
}
