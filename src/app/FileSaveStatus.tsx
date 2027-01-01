import { Button, Group, Text } from '@mantine/core';
import type { FileStatus } from './file-saver';

/** The user's folder or file that the open dashboard is saved to. */
export interface OpenFile {
  readonly name: string;
  /** Why it is not saved; null while saving works. */
  readonly problem: Extract<FileStatus, { kind: 'failed' | 'not-allowed' }> | null;
  readonly onAllow: () => void;
}

/** Why the open dashboard is not saved to the user's files; nothing while saving works. */
export function FileSaveStatus({ file: { name, problem, onAllow } }: { file: OpenFile }) {
  if (problem === null) return null;
  if (problem.kind === 'failed') {
    const text = `Not saved to ${name}: ${problem.reason}`;
    return (
      <Text role="alert" size="xs" c="red" lineClamp={2} title={text}>
        {text}
      </Text>
    );
  }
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
