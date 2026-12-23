import { Paper, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';

interface Props {
  /** Whether files are being dragged over the window. */
  dragging: boolean;
  children: ReactNode;
}

/** The start page's open and drop area. */
export function OpenDashboard({ dragging, children }: Props) {
  return (
    <Paper
      component="section"
      aria-label="Open a dashboard"
      p="xl"
      style={{
        border: `2px dashed ${
          dragging ? 'var(--mantine-primary-color-filled)' : 'var(--mantine-color-default-border)'
        }`,
      }}
    >
      <Stack align="center" gap="md">
        {children}
        <Text size="sm" c="dimmed">
          …or drop a .simhubdash file or a dashboard folder here.
        </Text>
      </Stack>
    </Paper>
  );
}
