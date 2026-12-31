import { Text } from '@mantine/core';
import type { CSSProperties, KeyboardEvent } from 'react';

const FILLED = 'var(--mantine-primary-color-filled)';

/**
 * How a row of the screen list looks: filled when the canvas shows it, with a bar at its side when
 * Properties shows its settings, and framed when dragged items would drop on it.
 */
export function rowStyle(
  onCanvas: boolean,
  settingsShown: boolean,
  dropping: boolean,
): CSSProperties {
  const shadows = [
    ...(dropping ? [`inset 0 0 0 1px ${FILLED}`] : []),
    ...(settingsShown ? [`inset 3px 0 0 ${FILLED}`] : []),
  ];
  return {
    cursor: 'pointer',
    borderRadius: 4,
    ...(onCanvas && { background: 'var(--mantine-primary-color-light)' }),
    ...(shadows.length > 0 && { boxShadow: shadows.join(', ') }),
  };
}

export function RowName({ label }: { label: string }) {
  return (
    <Text component="span" data-row-name size="sm" truncate style={{ flex: 1 }} title={label}>
      {label}
    </Text>
  );
}

export function rowKey(
  event: KeyboardEvent<HTMLElement>,
  open: () => void,
  rename: (() => void) | null,
) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') open();
  else if (event.key === 'F2' && rename !== null) rename();
  else if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    event.currentTarget.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: left,
        clientY: bottom,
      }),
    );
  } else return;
  event.preventDefault();
  event.stopPropagation();
}
