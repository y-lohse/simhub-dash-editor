import { Checkbox, Stack, Text, Title } from '@mantine/core';
import { memo, useEffect, useId } from 'react';
import { variableNameProblem, type VariableFlag } from '../model/edit-variables';
import { DraftField } from './DraftField';
import { FormulaButton } from './FormulaButton';
import { FormulaCard } from './FormulaCard';
import { FieldRow } from './FieldRow';
import type { SelectedVariable, VariableActions } from './use-variables';
import { variableMode } from './variable-mode';

const nothing = () => undefined;

interface Props {
  selected: SelectedVariable;
  /** Whether the variable is a widget file's, which the dashboard can pass a value to. */
  widget: boolean;
  actions: VariableActions;
}

/** The selected variable's settings. */
export const VariableSettingsPanel = memo(function VariableSettingsPanel({
  selected,
  widget,
  actions,
}: Props) {
  const { identity, index, variables, variable, result, formulaOpen, focusName } = selected;
  const id = useId();
  useEffect(() => {
    if (focusName === 0) return;
    const field = document.getElementById(id);
    if (field instanceof HTMLInputElement) {
      field.focus();
      field.select();
    }
  }, [focusName, id]);

  const flag = (label: string, key: VariableFlag) => (
    <Checkbox
      size="xs"
      label={label}
      checked={variable[key] ?? false}
      onChange={(event) => {
        actions.setFlag(identity, key, event.currentTarget.checked);
      }}
    />
  );

  return (
    <Stack gap={6} component="section" aria-label="Variable settings">
      <Title order={2} fz="md">
        Variable
      </Title>
      <FieldRow
        untouched={false}
        label={
          <Text component="label" htmlFor={id} size="xs">
            Name
          </Text>
        }
        control={
          <DraftField
            key={identity}
            id={id}
            label="Name"
            text={variable.VariableName ?? ''}
            refusal={(typed) => variableNameProblem(variables, index, typed) ?? ''}
            parse={(typed) =>
              variableNameProblem(variables, index, typed) === null ? typed : undefined
            }
            onStart={nothing}
            onAccept={(value) => {
              actions.rename(identity, String(value));
            }}
            onCancel={nothing}
            input={{}}
          />
        }
        note={null}
        extra={null}
        reset={null}
      />
      {flag('Compute only once', 'EvaluateOnlyOnce')}
      {flag('Compute before the screen is chosen', 'EvaluateBeforeScreenRoles')}
      {widget &&
        flag(
          'Use the value passed by the dashboard',
          'OverrideWithParentDashboardVariableWhenAvailable',
        )}
      <FormulaCard
        name="Formula"
        binding={{
          property: 'ValueExpression',
          mode: variableMode(variable),
          formula: variable.ValueExpression?.Expression ?? null,
        }}
        result={result}
        problems={selected.problems}
        open={formulaOpen}
        action={
          <FormulaButton name="Variable" has open={formulaOpen} onClick={actions.openFormula} />
        }
      />
      {widget && variable.OverrideWithParentDashboardVariableWhenAvailable && selected.passed && (
        <Text size="xs" c="dimmed">
          The dashboard passes this value, so the formula is not used.
        </Text>
      )}
    </Stack>
  );
});
