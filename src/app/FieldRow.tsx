import { Box, Group, Text } from '@mantine/core';
import type { ReactNode } from 'react';

/** One line of the panel: name, control, then the two small buttons' places. */
export function FieldRow({
  label,
  control,
  note,
  extra,
  reset,
  untouched,
  children,
}: {
  label: ReactNode;
  control: ReactNode;
  note: string | null;
  extra: ReactNode;
  reset: ReactNode;
  untouched: boolean;
  /** Under the line, over its whole width. */
  children?: ReactNode;
}) {
  return (
    <Box data-untouched={untouched || undefined}>
      <Group gap={4} wrap="nowrap" mih={30}>
        <Box w={112} style={{ flexShrink: 0 }}>
          {label}
        </Box>
        <Box style={{ flex: 1, minWidth: 0 }}>{control}</Box>
        <Box w={22} style={{ flexShrink: 0 }}>
          {extra}
        </Box>
        <Box w={22} style={{ flexShrink: 0 }}>
          {reset}
        </Box>
      </Group>
      {note !== null && (
        <Text size="xs" c="dimmed" ml={116}>
          {note}
        </Text>
      )}
      {children}
    </Box>
  );
}
