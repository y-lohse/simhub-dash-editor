import { Box, Group, Text, Title, UnstyledButton } from '@mantine/core';
import { useState, type ReactNode } from 'react';

interface Props {
  baseSize: string;
  problemCount: number;
  /** The problem lists the count opens. */
  children: ReactNode;
}

/** The line under the canvas: the base size, and the problem count that opens the problem lists. */
export function StatusLine({ baseSize, problemCount, children }: Props) {
  const [open, setOpen] = useState(false);
  const border = '1px solid var(--mantine-color-default-border)';
  return (
    <>
      {open && (
        <Box
          role="region"
          aria-label="Problem list"
          px="sm"
          pb="xs"
          fz="sm"
          mah="40%"
          style={{ flexShrink: 0, overflow: 'auto', borderTop: border, overflowWrap: 'anywhere' }}
        >
          {children}
        </Box>
      )}
      <Group
        role="group"
        aria-label="Status"
        justify="space-between"
        wrap="nowrap"
        px="sm"
        h={28}
        style={{ flexShrink: 0, borderTop: border }}
      >
        <Text size="xs" c="dimmed">
          {baseSize}
        </Text>
        <UnstyledButton
          fz="xs"
          c={problemCount === 0 ? 'dimmed' : 'yellow'}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {problemCount === 0
            ? 'No problems'
            : `${String(problemCount)} ${problemCount === 1 ? 'problem' : 'problems'}`}
        </UnstyledButton>
      </Group>
    </>
  );
}

export function ProblemSection({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-label={label}>
      <Title order={2} fz="sm" mt="xs">
        {label} ({count})
      </Title>
      {children}
    </section>
  );
}
