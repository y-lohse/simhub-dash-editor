import { Button, Group, Text } from '@mantine/core';
import type { FileStatus } from './file-saver';

/** The user's folder or file that the open dashboard is saved to. */
export interface OpenFile {
  readonly name: string;
  readonly status: FileStatus | null;
  readonly onAllow: () => void;
}

/** Why the open dashboard is not saved to the user's files; nothing while saving works. */
export function FileSaveStatus({ file: { name, status, onAllow } }: { file: OpenFile }) {
  if (status?.kind === 'failed') {
    const text = `Not saved to ${name}: ${status.reason}`;
    return (
      <Text role="alert" size="xs" c="red" lineClamp={2} title={text}>
        {text}
      </Text>
    );
  }
  if (status?.kind !== 'not-allowed') return null;
  const text = `Changes are not saved to ${name}`;
  return (
    <Group wrap="nowrap" gap="xs" miw={0}>
      <Text role="alert" size="xs" c="yellow" lineClamp={2} title={text}>
        {text}
      </Text>
      <Button size="compact-xs" variant="light" style={{ flexShrink: 0 }} onClick={onAllow}>
        Allow saving
      </Button>
    </Group>
  );
}
