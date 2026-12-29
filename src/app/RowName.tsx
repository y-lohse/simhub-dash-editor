import { Group, Text, Title, UnstyledButton } from '@mantine/core';
import type { CSSProperties, RefObject } from 'react';
import type { screenMarks } from './screen-marks';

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
    borderRadius: 4,
    ...(onCanvas && { background: 'var(--mantine-primary-color-light)' }),
    ...(shadows.length > 0 && { boxShadow: shadows.join(', ') }),
  };
}

interface Props {
  button: RefObject<HTMLButtonElement | null>;
  label: string;
  /** Whether it heads the screens of a file. */
  heading: boolean;
  /** Shown on hover; null where the label says it all. */
  title: string | null;
  /** What a screen reader says besides the label. */
  description: string | undefined;
  marks: ReturnType<typeof screenMarks>;
  /** Whether the canvas shows it; null for a row that stands for no screen. */
  onCanvas: boolean | null;
  settingsShown: boolean;
  onClick: () => void;
  /** Null when it cannot be renamed here. */
  onRename: (() => void) | null;
}

/** The name in a row of the screen list, a button, with the marks of its screen. */
export function RowName({
  button,
  label,
  heading,
  title,
  description,
  marks,
  onCanvas,
  settingsShown,
  onClick,
  onRename,
}: Props) {
  const name = (
    <UnstyledButton
      ref={button}
      fz="sm"
      py={2}
      w={heading ? '100%' : undefined}
      title={title ?? undefined}
      aria-pressed={onCanvas ?? undefined}
      aria-current={settingsShown || undefined}
      aria-description={description}
      style={{ flex: '1 1 4em', minWidth: 0, overflowWrap: 'anywhere' }}
      onClick={onClick}
      onDoubleClick={onRename ?? undefined}
      onKeyDown={(event) => {
        if (event.key === 'F2') onRename?.();
      }}
    >
      {label}
    </UnstyledButton>
  );
  return (
    // The marks go under the name when the line has no room for both.
    <Group gap={6} style={{ flex: 1, minWidth: 0, rowGap: 0 }}>
      {heading ? (
        <Title order={3} fz="sm" fw="normal" lh="inherit" style={{ flex: '1 1 4em', minWidth: 0 }}>
          {name}
        </Title>
      ) : (
        name
      )}
      {marks !== null && (
        // The button's description says it to a screen reader.
        <Text size="xs" c="dimmed" lh={1.2} aria-hidden title={marks.description} onClick={onClick}>
          {marks.text}
        </Text>
      )}
    </Group>
  );
}
