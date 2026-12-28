import { Badge, Box, Code, Group, Stack, Text } from '@mantine/core';
import { useEffect, useRef, type ReactNode } from 'react';
import { FormulaResult } from './FormulaResult';
import type { ItemBinding } from './item-bindings';
import type { ShownResult } from './item-inspection';

/** A setting's formula and what it last gave, under the name `name`. */
export function FormulaCard({
  name,
  binding,
  result,
  problems,
  open,
  action,
  remove = null,
  label = null,
}: {
  name: string;
  /** Stands beside the name. */
  label?: ReactNode;
  binding: ItemBinding;
  result: ShownResult | null;
  /** The frame's problems for the binding, shown when it never computed. */
  problems: readonly string[];
  /** Whether its formula is the one in the editor. */
  open: boolean;
  /** The button that opens the formula. */
  action: ReactNode;
  /** The button that takes the formula away, where it is not left to the editor. */
  remove?: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  // It may have been opened from the canvas, with the card out of view.
  useEffect(() => {
    if (open) card.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  return (
    // The buttons stay outside the named group, the formula one in the column of the other settings'.
    <Group ref={card} align="flex-start" wrap="nowrap" gap={4}>
      <Stack gap={4} role="group" aria-label={name} style={{ flex: 1, minWidth: 0 }}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap={6} wrap="nowrap" miw={0}>
            <Text size="xs" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {name}
            </Text>
            {label}
          </Group>
          <Badge
            size="sm"
            variant="light"
            color={binding.mode === 'formula' ? 'blue' : 'gray'}
            style={{ flexShrink: 0 }}
          >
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
      {remove !== null && (
        <Box w={22} style={{ flexShrink: 0 }}>
          {remove}
        </Box>
      )}
      <Box w={22} style={{ flexShrink: 0 }}>
        {action}
      </Box>
    </Group>
  );
}
