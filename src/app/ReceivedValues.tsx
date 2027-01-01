import { Stack, Text } from '@mantine/core';
import { passedProperty, type PassedValue, type UnusedValue } from '../model/received-values';
import { rowValue } from './formula-row';
import { FormulaRow } from './FormulaRow';
import type { ShownResult } from './item-inspection';
import type { ShownReceivedValues } from './use-received-values';

interface Props {
  values: ShownReceivedValues;
  /** What the formula of a property last gave. */
  resultOf: (property: string) => ShownResult | null;
  /** The frame's problems for a property. */
  problemsOf: (property: string) => readonly string[];
  openFormula: string | null;
  onToggleFormula: (property: string) => void;
  /** Takes away the passed value at a place of the item's list. */
  onRemove: (index: number) => void;
}

const WHY: Record<UnusedValue['why'], string | null> = {
  repeated: 'Only the first value of this name counts.',
  'not taken': 'The widget uses its own value for this variable.',
  'not read': null,
};

/** What a widget item gives its widget: a line for each value the widget takes from its dashboard. */
export function ReceivedValues({
  values: { file, received, unused, own },
  resultOf,
  problemsOf,
  openFormula,
  onToggleFormula,
  onRemove,
}: Props) {
  // Of several with one name only the first is computed for the widget, and can be edited.
  const passedRow = ({ index, variable }: PassedValue, why: UnusedValue['why'] | null = null) => {
    const repeated = why === 'repeated';
    const name = variable.VariableName ?? '';
    const property = passedProperty(name);
    return (
      <FormulaRow
        key={`passed ${String(index)}`}
        name={name === '' ? '(no name)' : name}
        property={property}
        button={repeated ? null : `received value ${name}`}
        verbatim
        open={!repeated && openFormula === property}
        onToggle={onToggleFormula}
        bare={false}
        passed={index}
        onRemove={onRemove}
        unused={why === null ? undefined : WHY[why]}
        dimmed={why === 'not taken'}
        {...rowValue(
          repeated ? null : resultOf(property),
          repeated ? [] : problemsOf(property),
          false,
        )}
      />
    );
  };

  return (
    <Stack gap="xs" role="group" aria-label="Values received">
      <Text size="xs" fw={600}>
        Values received
      </Text>
      {received.length === 0 && (
        <Text size="xs" c="dimmed">
          {file === undefined
            ? 'Choose a widget file to see the values it takes.'
            : 'This widget takes no values from the dashboard.'}
        </Text>
      )}
      {received.map(({ name, passed, declaredAt }) =>
        passed === null ? (
          <FormulaRow
            key={`own ${name}`}
            name={name}
            property={passedProperty(name)}
            button={`received value ${name}`}
            verbatim
            has={false}
            hint="Not set, so the widget uses its own value"
            open={openFormula === passedProperty(name)}
            onToggle={onToggleFormula}
            bare={false}
            passed={null}
            onRemove={null}
            unused={undefined}
            dimmed
            {...rowValue(declaredAt === null ? null : (own[declaredAt] ?? null), [], false)}
          />
        ) : (
          passedRow(passed)
        ),
      )}
      {unused.map(({ why, ...passed }) => passedRow(passed, why))}
    </Stack>
  );
}
