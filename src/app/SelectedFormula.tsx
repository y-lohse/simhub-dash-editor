import { useCallback, useMemo } from 'react';
import type { DashboardVariable } from '../model/dashboard';
import type { InputUse } from '../model/input-finder';
import { passedName } from '../model/received-values';
import type { ScaleField } from './ColourScale';
import type { FormatField } from './FormatCodeField';
import { FormulaEditor } from './FormulaEditor';
import { isColourSetting, takesFormat } from './formula-target';
import type { ShownInspection } from './item-inspection';
import { itemType } from './item-summary';
import { SETTINGS } from './setting-table';
import type { TestState } from './test-state';
import type { SetValues } from './test-values';
import type { FormulaSession } from './use-formula-session';
import type { InspectedItem } from './use-item-inspection';

export const JAVASCRIPT_FORMULA =
  'This is a JavaScript formula. The editor cannot run or change JavaScript, so it only shows it and keeps it exactly as it is.';
export const UNKNOWN_FORMULA =
  'The editor does not know this kind of formula, so it cannot change it and keeps it as it is.';

interface Props {
  inspected: InspectedItem;
  shown: ShownInspection | null;
  session: FormulaSession;
  /** The variables of the item's file. */
  variables: readonly DashboardVariable[];
  /** The names a formula of the item's file can read as `[variable.…]`. */
  variableNames: readonly string[];
  dashboardInputs: readonly InputUse[];
  /** Why the frame could not compute the formula, one reason per line. */
  problems: string;
  values: SetValues;
  onTestStateChange: (change: Partial<TestState>) => void;
}

/** The formula editor on the item's formula that the session has open. */
export function SelectedFormula({
  inspected,
  shown,
  session,
  variables,
  variableNames,
  dashboardInputs,
  problems,
  values,
  onTestStateChange,
}: Props) {
  const { property, binding, writeFormat } = session;
  const item = inspected.item;
  const code = binding?.kind === 'Formula' ? (binding.props.FormatString ?? '') : '';
  const mode = inspected.bindings.find((one) => one.property === property)?.mode ?? 'formula';
  const locked =
    mode === 'JavaScript (unsupported)'
      ? JAVASCRIPT_FORMULA
      : mode === 'unknown'
        ? UNKNOWN_FORMULA
        : null;
  const formatted = property !== null && takesFormat(item, property);
  const formatState = locked !== null ? 'locked' : binding === undefined ? 'missing' : 'editable';
  const format = useMemo(
    (): FormatField | null =>
      formatted ? { code, state: formatState, onChange: writeFormat } : null,
    [formatted, code, formatState, writeFormat],
  );
  const onValuesChange = useCallback(
    (setValues: SetValues) => {
      onTestStateChange({ setValues });
    },
    [onTestStateChange],
  );
  const { bindings } = inspected;
  const index = bindings.findIndex((one) => one.property === property);
  const scale = binding?.kind === 'ColorGradient' ? binding.props : null;
  // A formula that cannot be changed shows the scale it has, and offers none.
  const scalable =
    property !== null &&
    isColourSetting(item.kind, property) &&
    binding?.kind !== 'Opaque' &&
    (locked === null || scale !== null);
  const number = shown?.results[index]?.number ?? null;
  const { rewrite } = session;
  const scaleField = useMemo(
    // Also without a formula: choosing the scale writes one.
    (): ScaleField | null =>
      scalable ? { locked: locked !== null, scale, number, rewrite } : null,
    [scalable, locked, scale, number, rewrite],
  );
  if (property === null) return null;
  const setting = SETTINGS.find((one) => one.key === property);
  const passed = passedName(property);
  const settingName =
    setting === undefined
      ? passed === null
        ? property
        : `Received value ${passed}`
      : setting.set === null
        ? setting.label
        : `${setting.set} ${setting.label.toLowerCase()}`;
  const name = item.props['Name'];
  return (
    <FormulaEditor
      // Not a `key` here: the reference's search stays for the next formula.
      formulaKey={`${inspected.key}/${property}`}
      variables={variables}
      dashboardInputs={dashboardInputs}
      title={`${typeof name === 'string' && name !== '' ? name : itemType(item)} · ${settingName}`}
      mode={mode}
      text={binding?.kind === 'Opaque' ? '' : (binding?.props.Formula?.Expression ?? '')}
      locked={locked}
      variableNames={variableNames}
      reveal={session.reveal}
      autoFocus
      // A scale's formula gives a number, so a name in its result is no colour.
      colourSetting={scale === null && isColourSetting(item.kind, property)}
      onChange={session.write}
      onRemove={binding === undefined || locked !== null ? null : session.remove}
      onClose={session.close}
      result={shown?.results[index] ?? null}
      notComputed={
        binding === undefined
          ? 'There is no formula yet. Type one.'
          : problems || 'Not computed yet. A hidden item computes nothing.'
      }
      values={values}
      onValuesChange={onValuesChange}
      format={format}
      scale={scaleField}
    />
  );
}
