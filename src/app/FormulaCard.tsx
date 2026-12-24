import { Badge, Box, Code, Group, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { FormulaResult } from './FormulaResult';
import type { ItemBinding } from './item-bindings';
import type { ShownResult } from './item-inspection';

/** A setting's formula and what it last gave, under the name `name`. */
export function FormulaCard({
  name,
  binding,
  result,
  problems,
  action,
}: {
  name: string;
  binding: ItemBinding;
  result: ShownResult | null;
  /** The frame's problems for the binding, shown when it never computed. */
  problems: readonly string[];
  /** The button that opens the formula. */
  action: ReactNode;
}) {
  return (
    // The button stays outside the named group, in the column of the other settings' buttons.
    <Group align="flex-start" wrap="nowrap" gap={4}>
      <Stack gap={4} role="group" aria-label={name} style={{ flex: 1, minWidth: 0 }}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
            {name}
          </Text>
          <Badge size="sm" variant="light" color={binding.mode === 'formula' ? 'blue' : 'gray'}>
            {binding.mode}
          </Badge>
        </Group>
        <Code
          block
          aria-label="Formula"
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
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
