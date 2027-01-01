import { Box, Button, Group, Menu, Switch, Text, Title, UnstyledButton } from '@mantine/core';
import { useRef, useState, type ReactNode } from 'react';
import { ZOOM_STEP, type CanvasView } from './use-canvas-view';
import type { GuideControl } from './use-guides';

interface Props {
  guides: GuideControl;
  baseSize: string;
  view: CanvasView;
  /** Where the dragged items are, or their size, shown over `baseSize`; null without a drag. */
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
  guides,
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
        gap="xs"
        px="sm"
        py={2}
        style={{ flexShrink: 0, borderTop: border, rowGap: 2, whiteSpace: 'nowrap' }}
        mih={28}
      >
        <Box pos="relative">
          <Text size="xs" c="dimmed">
            {baseSize}
          </Text>
          {/* Over the line, as a drag that wrapped it would move the canvas. */}
          {position !== null && (
            <Text
              size="xs"
              pos="absolute"
              top={0}
              left={0}
              pr="sm"
              bg="var(--mantine-color-body)"
              style={{ zIndex: 1 }}
              data-testid="move-position"
            >
              {position}
            </Text>
          )}
        </Box>
        <Group wrap="nowrap" gap="xs">
          <GuidesMenu control={guides} />
          <Switch
            size="xs"
            label="Snap"
            checked={snapping}
            onChange={(event) => {
              onSnappingChange(event.currentTarget.checked);
            }}
          />
        </Group>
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

function GuidesMenu({ control }: { control: GuideControl }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Menu
      transitionProps={{ duration: 0 }}
      position="top"
      returnFocus={false}
      onClose={() => button.current?.focus()}
    >
      <Menu.Target>
        <Button ref={button} size="compact-xs" variant="subtle" color="gray">
          Guides
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.CheckboxItem
          checked={control.visible}
          onChange={control.setVisible}
          closeMenuOnClick
          rightSection={
            <Text size="xs" c="dimmed">
              Shift + R
            </Text>
          }
        >
          Show rulers and guides
        </Menu.CheckboxItem>
        <Menu.CheckboxItem checked={control.locked} onChange={control.setLocked} closeMenuOnClick>
          Lock guides
        </Menu.CheckboxItem>
        <Menu.Divider />
        <Menu.Item onClick={control.grid.open} aria-haspopup="dialog">
          Guides from a grid…
        </Menu.Item>
        <Menu.Item disabled={!control.hasGuides} onClick={control.deleteAll}>
          Delete all guides
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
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
