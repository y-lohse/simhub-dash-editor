import { Code, Group, NativeSelect, Stack, Text, Title } from '@mantine/core';
import type { HardwareField } from './hardware-values';
import { CONTROL_LABELS, ValueControl } from './InputRow';
import {
  CONTROL_TYPES,
  resetTestValue,
  setTestValue,
  startingValue,
  type SetValues,
} from './test-values';
import type { VariableGroup } from './variable-display';

interface Props {
  hardware: readonly HardwareField[];
  /** By hardware call key. */
  values: SetValues;
  onChange: (values: SetValues) => void;
  variables: readonly VariableGroup[] | null;
}

const NO_TEST_VALUE = '';

/** The hardware and system calls' test values, and the dashboard variables' live values. */
export function OtherTab({ hardware, values, onChange, variables }: Props) {
  return (
    <Stack gap="lg">
      <section aria-label="Hardware values">
        <Title order={4} mb="xs">
          Hardware values
        </Title>
        {hardware.length === 0 ? (
          <Text size="sm">This dashboard makes no hardware or system calls.</Text>
        ) : (
          <Stack gap="sm">
            {hardware.map((field) => (
              <HardwareRow
                key={field.key ?? field.label}
                field={field}
                values={values}
                onChange={onChange}
              />
            ))}
          </Stack>
        )}
      </section>
      <section aria-label="Variables">
        <Title order={4} mb="xs">
          Variables
        </Title>
        {variables === null ? (
          <Text size="sm">Not computed yet.</Text>
        ) : variables.length === 0 ? (
          <Text size="sm">This screen has no dashboard variables.</Text>
        ) : (
          <Stack gap="md">
            {variables.map((group) => (
              <section key={group.key} aria-label={group.title}>
                <Text size="sm" fw={600} mb={4} style={{ overflowWrap: 'anywhere' }}>
                  {group.title}
                </Text>
                <Stack gap={6}>
                  {group.variables.map((variable, index) => (
                    <Stack key={index} gap={2} role="group" aria-label={variable.name}>
                      <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
                        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                          {variable.name}
                        </Text>
                        <Code style={{ overflowWrap: 'anywhere' }}>{variable.value}</Code>
                      </Group>
                      {variable.problems.map((problem) => (
                        <Text key={problem} size="xs" c="red">
                          {problem}
                        </Text>
                      ))}
                    </Stack>
                  ))}
                </Stack>
              </section>
            ))}
          </Stack>
        )}
      </section>
    </Stack>
  );
}

function HardwareRow({
  field,
  values,
  onChange,
}: {
  field: HardwareField;
  values: SetValues;
  onChange: (values: SetValues) => void;
}) {
  const { label } = field;
  return (
    <Stack gap={4} role="group" aria-label={label}>
      <Text size="sm" fw={500} style={{ overflowWrap: 'anywhere' }}>
        {label}
      </Text>
      {field.key === null ? (
        <Text size="xs" c="dimmed">
          {field.reason} It can&apos;t be given a test value.
        </Text>
      ) : (
        <HardwareValue label={label} hardwareKey={field.key} values={values} onChange={onChange} />
      )}
    </Stack>
  );
}

function HardwareValue({
  label,
  hardwareKey,
  values,
  onChange,
}: {
  label: string;
  hardwareKey: string;
  values: SetValues;
  onChange: (values: SetValues) => void;
}) {
  const value = values.get(hardwareKey);
  return (
    <>
      <NativeSelect
        size="xs"
        aria-label={`Type of ${label}`}
        value={value?.type ?? NO_TEST_VALUE}
        data={[
          { value: NO_TEST_VALUE, label: 'No test value' },
          ...CONTROL_TYPES.map((control) => ({
            value: control,
            label: CONTROL_LABELS[control],
          })),
        ]}
        onChange={(event) => {
          const control = CONTROL_TYPES.find((c) => c === event.currentTarget.value);
          onChange(
            control === undefined
              ? resetTestValue(values, hardwareKey)
              : setTestValue(values, hardwareKey, startingValue(label, control)),
          );
        }}
      />
      {value !== undefined && (
        <ValueControl
          name={label}
          type="unknown"
          value={value}
          onChange={(next) => {
            onChange(setTestValue(values, hardwareKey, next));
          }}
        />
      )}
    </>
  );
}
