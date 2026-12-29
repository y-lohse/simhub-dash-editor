import { ActionIcon } from '@mantine/core';

/** The one way to add something: a “+”. */
export function AddButton({
  label,
  onClick,
}: {
  /** What it adds, as its tooltip and its name for screen readers. */
  label: string;
  onClick: () => void;
}) {
  return (
    <ActionIcon
      size="sm"
      variant="subtle"
      color="gray"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      +
    </ActionIcon>
  );
}
