import { ActionIcon, Badge, Box, Group, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { passedProperty, type PassedValue, type UnusedValue } from '../model/received-values';
import { FormulaButton } from './FormulaButton';
import { FormulaCard } from './FormulaCard';
import { FormulaResult } from './FormulaResult';
import type { ShownResult } from './item-inspection';
import type { ShownReceivedValues } from './use-received-values';
import { variableMode } from './variable-mode';

interface Props {
  values: ShownReceivedValues;
  /** What the formula of a property last gave. */
  resultOf: (property: string) => ShownResult | null;
  /** The frame's problems for a property. */
  problemsOf: (property: string) => readonly string[];
  openFormula: string | null;
  onOpenFormula: (property: string) => void;
  /** Takes away the passed value at a place of the item's list. */
  onRemove: (index: number) => void;
}

const WHY: Record<UnusedValue['why'], string> = {
  repeated: 'Only the first value of this name counts.',
  'not taken': 'The widget uses its own value for this variable.',
  'not read': 'The widget never reads it.',
};

/** What a widget item gives its widget: a line for each value the widget takes from its dashboard. */
export function ReceivedValues({
  values: { file, received, unused, own },
  resultOf,
  problemsOf,
  openFormula,
  onOpenFormula,
  onRemove,
}: Props) {
  const formulaButton = (name: string, has: boolean) => (
    <FormulaButton
      name={`received value ${name}`}
      verbatim
      has={has}
      open={openFormula === passedProperty(name)}
      onClick={() => {
        onOpenFormula(passedProperty(name));
      }}
    />
  );
  // Of several with one name only the first is computed for the widget, and can be edited.
  const passedCard = ({ index, variable }: PassedValue, repeated: boolean) => {
    const name = variable.VariableName ?? '';
    const property = passedProperty(name);
    const label = `Stop passing ${name}`;
    return (
      <FormulaCard
        name={name === '' ? '(no name)' : name}
        binding={{
          property,
          mode: variableMode(variable),
          formula: variable.ValueExpression?.Expression ?? null,
        }}
        result={repeated ? null : resultOf(property)}
        problems={repeated ? [] : problemsOf(property)}
        open={!repeated && openFormula === property}
        action={repeated ? null : formulaButton(name, true)}
        reset={
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={label}
            title={label}
            onClick={() => {
              onRemove(index);
            }}
          >
            ×
          </ActionIcon>
        }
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
          <OwnValue
            key={`own ${name}`}
            name={name}
            result={declaredAt === null ? null : (own[declaredAt] ?? null)}
            action={formulaButton(name, false)}
          />
        ) : (
          <div key={`passed ${String(passed.index)}`}>{passedCard(passed, false)}</div>
        ),
      )}
      {unused.map(({ why, ...passed }) => (
        <Stack key={`passed ${String(passed.index)}`} gap={2}>
          {passedCard(passed, why === 'repeated')}
          <Group gap={6} wrap="nowrap" align="flex-start">
            <Badge size="xs" color="yellow" variant="light" style={{ flexShrink: 0 }}>
              Unused
            </Badge>
            <Text size="xs" c="dimmed">
              {WHY[why]}
            </Text>
          </Group>
        </Stack>
      ))}
    </Stack>
  );
}

/** A value the item does not set. */
function OwnValue({
  name,
  result,
  action,
}: {
  name: string;
  result: ShownResult | null;
  action: ReactNode;
}) {
  return (
    <Group align="flex-start" wrap="nowrap" gap={4}>
      <Stack gap={4} role="group" aria-label={name} style={{ flex: 1, minWidth: 0 }}>
        <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
          {name}
        </Text>
        <Text size="xs" c="dimmed">
          Not set: the widget’s own value.
        </Text>
        {result === null ? (
          <Text size="xs" c="dimmed">
            Not computed.
          </Text>
        ) : (
          <FormulaResult result={result} />
        )}
      </Stack>
      <Box w={22} style={{ flexShrink: 0 }}>
        {action}
      </Box>
      <Box w={22} style={{ flexShrink: 0 }} />
    </Group>
  );
}
