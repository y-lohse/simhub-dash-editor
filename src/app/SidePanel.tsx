import { ActionIcon, Group } from '@mantine/core';
import { useRef, useState, type ReactNode } from 'react';

const DEFAULT_WIDTH = 380;
const MAX_WIDTH = 900;
const KEY_STEP = 20;

const clampWidth = (width: number) => Math.min(Math.max(width, DEFAULT_WIDTH), MAX_WIDTH);

interface Props {
  label: string;
  children: ReactNode;
}

/**
 * A panel on the right of the page, about 380 px wide, that its left edge drags wider and that
 * collapses to a single button. Mantine has no resizable panel, hence the hand-made edge.
 */
export function SidePanel({ label, children }: Props) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [collapsed, setCollapsed] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  if (collapsed) {
    return (
      <aside aria-label={label} style={{ flexShrink: 0 }}>
        <ActionIcon
          variant="light"
          aria-label={`Expand ${label.toLowerCase()}`}
          title={`Expand ${label.toLowerCase()}`}
          onClick={() => {
            setCollapsed(false);
          }}
        >
          ‹
        </ActionIcon>
      </aside>
    );
  }
  return (
    <aside aria-label={label} style={{ width, flexShrink: 0, display: 'flex', gap: 6 }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label.toLowerCase()}`}
        aria-valuemin={DEFAULT_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        style={{
          width: 6,
          flexShrink: 0,
          alignSelf: 'stretch',
          cursor: 'col-resize',
          touchAction: 'none',
          background: 'var(--mantine-color-default-border)',
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startX: event.clientX, startWidth: width };
        }}
        onPointerMove={(event) => {
          if (drag.current === null) return;
          setWidth(clampWidth(drag.current.startWidth + drag.current.startX - event.clientX));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setWidth(clampWidth(width + KEY_STEP));
          else if (event.key === 'ArrowRight') setWidth(clampWidth(width - KEY_STEP));
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Group justify="flex-end">
          <ActionIcon
            variant="subtle"
            aria-label={`Collapse ${label.toLowerCase()}`}
            title={`Collapse ${label.toLowerCase()}`}
            onClick={() => {
              setCollapsed(true);
            }}
          >
            ›
          </ActionIcon>
        </Group>
        {children}
      </div>
    </aside>
  );
}
