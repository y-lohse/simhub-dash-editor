import { Code, Group, Text } from '@mantine/core';
import type { ShownResult } from './item-inspection';

/** What a formula last gave: its result, what the setting got from it, and why it failed. */
export function FormulaResult({ result }: { result: ShownResult }) {
  return (
    <>
      {result.result === null && result.value === null && result.problems.length === 0 && (
        <Text size="xs">No result: the formula has an error.</Text>
      )}
      {result.result !== null && (
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <Text size="xs">Result</Text>
          <Code aria-label="Result" style={{ overflowWrap: 'anywhere' }}>
            {result.result}
          </Code>
          <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
            {result.type}
          </Text>
        </Group>
      )}
      {result.value !== null && (
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <Text size="xs">
            {result.result === null || (result.format?.reason ?? null) !== null ? 'Keeps' : 'Sets'}
          </Text>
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
  );
}
