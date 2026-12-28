import { Text } from '@mantine/core';
import type { SaveStatus as Status } from './saver';

/** Why the open dashboard is not saved in this browser; nothing while saving works. */
export function SaveStatus({ status }: { status: Status }) {
  if (status.kind !== 'failed') return null;
  const text = `Not saved in this browser: ${status.reason}`;
  // An alert, as a status that appears with its text already there may not be read out.
  return (
    <Text role="alert" size="xs" c="red" lineClamp={2} title={text}>
      {text}
    </Text>
  );
}
