import { ActionIcon } from '@mantine/core';

/** The ƒ button of a setting: filled when it has a formula, outlined while that one is open. */
export function FormulaButton({
  name,
  verbatim = false,
  has,
  open,
  onClick,
}: {
  /** The setting's name. */
  name: string;
  /** Whether `name` holds one the user wrote, whose capitals stay. */
  verbatim?: boolean;
  has: boolean;
  open: boolean;
  onClick: () => void;
}) {
  const label = `${has ? 'Edit formula of' : 'Add formula to'} ${verbatim ? name : name.toLowerCase()}`;
  return (
    <ActionIcon
      variant={has ? 'filled' : 'subtle'}
      color={has ? 'violet' : 'gray'}
      size="sm"
      aria-label={label}
      aria-pressed={open}
      title={label}
      fs="italic"
      style={open ? { outline: '2px solid var(--mantine-color-violet-3)' } : undefined}
      onClick={onClick}
    >
      ƒ
    </ActionIcon>
  );
}
