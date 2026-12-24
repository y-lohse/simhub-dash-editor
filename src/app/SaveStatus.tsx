import { Text } from '@mantine/core';
import type { SaveStatus as Status } from './saver';

/** Whether the open dashboard is saved in this browser. */
export function SaveStatus({ status }: { status: Status }) {
  const failed = status.kind === 'failed';
  const text = failed
    ? `Not saved in this browser: ${status.reason}`
    : status.kind === 'saving'
      ? 'Saving…'
      : 'Saved in this browser';
  return (
    <Text
      role="status"
      size="xs"
      c={failed ? 'red' : 'dimmed'}
      lineClamp={failed ? 2 : 1}
      title={text}
    >
      {text}
    </Text>
  );
}
