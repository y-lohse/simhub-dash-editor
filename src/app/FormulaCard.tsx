import { Badge, Code, Group, Stack, Text } from '@mantine/core';
import type { ItemBinding } from './item-bindings';
import type { ShownResult } from './item-inspection';

/** A setting's formula and what it last gave, under the name `name`. */
export function FormulaCard({
  name,
  binding,
  result,
  problems,
}: {
  name: string;
  binding: ItemBinding;
  result: ShownResult | null;
  /** The frame's problems for the binding, shown when it never computed. */
  problems: readonly string[];
}) {
  return (
    <Stack gap={4} role="group" aria-label={name}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
          {name}
        </Text>
        <Badge size="sm" variant="light" color={binding.mode === 'formula' ? 'blue' : 'gray'}>
          {binding.mode}
        </Badge>
      </Group>
      <Code block aria-label="Formula" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {binding.formula ?? '(no formula)'}
      </Code>
      {result === null ? (
        <>
          <Text size="xs" c="dimmed">
            Not computed.
          </Text>
          {problems.map((problem) => (
            <Text key={problem} size="xs" c="red">
              {problem}
            </Text>
          ))}
        </>
      ) : (
        <>
          {result.result !== null && (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <Text size="xs">Result</Text>
              <Code aria-label="Result" style={{ overflowWrap: 'anywhere' }}>
                {result.result}
              </Code>
            </Group>
          )}
          {result.value !== null && (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <Text size="xs">{result.result === null ? 'Keeps' : 'Sets'}</Text>
              <Code aria-label="Value" style={{ overflowWrap: 'anywhere' }}>
                {result.value}
              </Code>
            </Group>
          )}
          {result.problems.map((problem) => (
            <Text key={problem} size="xs" c="red">
              {problem}
            </Text>
          ))}
        </>
      )}
    </Stack>
  );
}
