import { Badge, Tooltip, VisuallyHidden } from '@mantine/core';
import { useId } from 'react';

/** Marks a passed value with no effect; `reason` is its tooltip, null when there is none to add. */
export function UnusedLabel({ reason }: { reason: string | null }) {
  const id = useId();
  const badge = (
    <Badge
      size="xs"
      color="yellow"
      variant="light"
      style={{ flexShrink: 0 }}
      {...(reason === null ? {} : { tabIndex: 0, 'aria-describedby': id })}
    >
      Unused
    </Badge>
  );
  if (reason === null) return badge;
  return (
    <>
      <Tooltip
        label={reason}
        multiline
        maw={260}
        events={{ hover: true, focus: true, touch: true }}
      >
        {badge}
      </Tooltip>
      <VisuallyHidden id={id}>{reason}</VisuallyHidden>
    </>
  );
}
