import { ActionIcon, Box } from '@mantine/core';
import { useRef } from 'react';

/**
 * The reset of a setting or a test value, right after its name, in a place kept for it. The button
 * goes once used, so its place takes the focus: Tab goes on to the field, and as this is not a text
 * field the shortcuts, undo among them, still work.
 */
export function ResetButton({
  name,
  onReset,
}: {
  /** What it resets. */
  name: string;
  /** `null` when there is nothing to reset. */
  onReset: (() => void) | null;
}) {
  const place = useRef<HTMLDivElement>(null);
  return (
    <Box ref={place} tabIndex={-1} w={22} h={22} style={{ flexShrink: 0 }}>
      {onReset !== null && (
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={`Reset ${name}`}
          title="Reset"
          onClick={() => {
            place.current?.focus();
            onReset();
          }}
        >
          ↺
        </ActionIcon>
      )}
    </Box>
  );
}
