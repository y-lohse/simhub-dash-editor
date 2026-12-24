import { Box, Button, Group, Switch, Text, Title, UnstyledButton } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { ZOOM_STEP, type CanvasView } from './use-canvas-view';

interface Props {
  baseSize: string;
  view: CanvasView;
  /** Where the dragged items are, or their size; null without a drag. */
  position: string | null;
  snapping: boolean;
  onSnappingChange: (snapping: boolean) => void;
  problemCount: number;
  /** The problem lists the count opens. */
  children: ReactNode;
}

/**
 * The line under the canvas: the base size, the Snap switch, the zoom and its buttons, and the
 * problem count that opens the problem lists.
 */
export function StatusLine({
  baseSize,
  view,
  position,
  snapping,
  onSnappingChange,
  problemCount,
  children,
}: Props) {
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
        <Group wrap="nowrap" gap="sm">
          <Text size="xs" c="dimmed">
            {baseSize}
          </Text>
          {position !== null && (
            <Text size="xs" data-testid="move-position">
              {position}
            </Text>
          )}
        </Group>
        <Switch
          size="xs"
          label="Snap"
          checked={snapping}
          onChange={(event) => {
            onSnappingChange(event.currentTarget.checked);
          }}
        />
        <ZoomControls view={view} />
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

function ZoomControls({ view }: { view: CanvasView }) {
  const { placement, zoomBy, actualSize, fit } = view;
  const button = { size: 'compact-xs', variant: 'subtle', color: 'gray' } as const;
  return (
    <Group role="group" aria-label="Zoom" wrap="nowrap" gap={4}>
      <Button
        {...button}
        aria-label="Zoom out"
        onClick={() => {
          zoomBy(1 / ZOOM_STEP);
        }}
      >
        −
      </Button>
      <Text size="xs" c="dimmed" w={40} ta="center" aria-label="Zoom level">
        {placement === null ? '' : `${String(Math.round(placement.scale * 100))}%`}
      </Text>
      <Button
        {...button}
        aria-label="Zoom in"
        onClick={() => {
          zoomBy(ZOOM_STEP);
        }}
      >
        +
      </Button>
      <Button {...button} aria-label="Zoom to 100%" onClick={actualSize}>
        100%
      </Button>
      <Button {...button} onClick={fit}>
        Fit
      </Button>
    </Group>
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
