import { ActionIcon, Box } from '@mantine/core';
import { useRef, useState, type ReactNode, type Ref } from 'react';

const KEY_STEP = 20;

export const PANEL_BORDER = '1px solid var(--mantine-color-default-border)';
/** On a collapsed panel's element: the width it has when expanded. */
export const EXPANDED_WIDTH = 'data-expanded-width';

interface Props {
  side: 'left' | 'right';
  label: string;
  /** Widths in CSS pixels; the panel starts at `defaultWidth`. */
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  children: ReactNode;
  /** The panel's own element, for what is placed over it. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * A panel beside the canvas that its inner edge drags wider and that collapses to a single button.
 * Collapsed, its content stays mounted.
 */
export function SidePanel({
  side,
  label,
  defaultWidth,
  minWidth,
  maxWidth,
  collapsed,
  onCollapsedChange,
  children,
  ref,
}: Props) {
  const [width, setWidth] = useState(defaultWidth);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const clampWidth = (next: number) => Math.min(Math.max(next, minWidth), maxWidth);
  // Moving the edge towards this direction widens the panel.
  const outward = side === 'left' ? 1 : -1;
  const name = label.toLowerCase();

  return (
    <Box
      component="aside"
      aria-label={label}
      ref={ref}
      {...{ [EXPANDED_WIDTH]: collapsed ? width : undefined }}
      style={{
        display: 'flex',
        flexDirection: side === 'left' ? 'row-reverse' : 'row',
        width: collapsed ? 'auto' : width,
        minWidth: collapsed ? 'auto' : minWidth,
        flexShrink: collapsed ? 0 : 1,
        minHeight: 0,
        borderLeft: side === 'right' ? PANEL_BORDER : undefined,
        borderRight: side === 'left' ? PANEL_BORDER : undefined,
      }}
    >
      {collapsed && (
        <ActionIcon
          variant="light"
          m={4}
          aria-label={`Expand ${name}`}
          title={`Expand ${name}`}
          onClick={() => {
            onCollapsedChange(false);
          }}
        >
          {side === 'left' ? '›' : '‹'}
        </ActionIcon>
      )}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${name}`}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        tabIndex={0}
        hidden={collapsed}
        style={{
          width: 5,
          flexShrink: 0,
          cursor: 'col-resize',
          touchAction: 'none',
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startX: event.clientX, startWidth: width };
        }}
        onPointerMove={(event) => {
          if (drag.current === null) return;
          const { startX, startWidth } = drag.current;
          setWidth(clampWidth(startWidth + outward * (event.clientX - startX)));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setWidth(clampWidth(width - outward * KEY_STEP));
          else if (event.key === 'ArrowRight') setWidth(clampWidth(width + outward * KEY_STEP));
        }}
      />
      <Box
        pos="relative"
        style={{
          display: collapsed ? 'none' : 'flex',
          flexDirection: 'column',
          flex: 1,
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <ActionIcon
          variant="subtle"
          color="gray"
          pos="absolute"
          top={6}
          right={4}
          style={{ zIndex: 3 }}
          aria-label={`Collapse ${name}`}
          title={`Collapse ${name}`}
          onClick={() => {
            onCollapsedChange(true);
          }}
        >
          {side === 'left' ? '‹' : '›'}
        </ActionIcon>
        {children}
      </Box>
    </Box>
  );
}
