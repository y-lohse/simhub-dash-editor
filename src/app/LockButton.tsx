import { ActionIcon } from '@mantine/core';
import classes from './LockButton.module.css';

interface Props {
  /** The item's name, or its type when it has none. */
  item: string;
  /** Whether the item's own padlock is closed. */
  locked: boolean;
  /** The name or type of the locked container the item is in, null when there is none. */
  container: string | null;
  onChange: (locked: boolean) => void;
}

/**
 * The padlock at the end of an item's row in the list. An open one shows only while the row is
 * hovered or focused; a faint closed one stands for the lock of a container.
 */
export function LockButton({ item, locked, container, onChange }: Props) {
  const inherited = container !== null && !locked;
  const hint =
    container === null
      ? undefined
      : `Locked on the canvas because its container “${container}” is locked.`;
  return (
    <ActionIcon
      className={locked || inherited ? undefined : classes['open']}
      size="sm"
      variant="subtle"
      color="gray"
      {...(inherited && { opacity: 0.45 })}
      aria-label={`${locked ? 'Unlock' : 'Lock'} ${item}`}
      aria-description={hint}
      title={hint ?? (locked ? 'Unlock' : 'Lock')}
      // The row would select the item or rename it, and the tree would take Space.
      onClick={(event) => {
        event.stopPropagation();
        onChange(!locked);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
      }}
    >
      <svg
        aria-hidden
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <rect x="3" y="7" width="10" height="7" rx="1" />
        <path d={locked || inherited ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V4a3 3 0 0 1 6 0'} />
      </svg>
    </ActionIcon>
  );
}
