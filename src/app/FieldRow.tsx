import { Box, Group, Text } from '@mantine/core';
import type { ReactNode } from 'react';

const NAME_WIDTH = 112;
const GAP = 4;
/** The name, then the place of its reset. */
const NAME_COLUMN = NAME_WIDTH + GAP + 22;
/** Where the control starts, for what stands under it. */
export const CONTROL_OFFSET = NAME_COLUMN + GAP;

/** One line of the panel: name and reset, control, then the formula button's place. */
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
      <Group gap={GAP} wrap="nowrap" mih={30}>
        <Group w={NAME_COLUMN} gap={GAP} wrap="nowrap" style={{ flexShrink: 0 }}>
          <Box miw={0} maw={NAME_WIDTH}>
            {label}
          </Box>
          {reset}
        </Group>
        <Box style={{ flex: 1, minWidth: 0 }}>{control}</Box>
        <Box w={22} style={{ flexShrink: 0 }}>
          {extra}
        </Box>
      </Group>
      {note !== null && (
        <Text size="xs" c="dimmed" ml={CONTROL_OFFSET}>
          {note}
        </Text>
      )}
      {children}
    </Box>
  );
}
