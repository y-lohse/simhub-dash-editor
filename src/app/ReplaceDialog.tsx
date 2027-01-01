import { Button, Group, Modal, Stack, Text } from '@mantine/core';

interface Props {
  asking: boolean;
  /** What replaces the open dashboard. */
  action: 'open' | 'create';
  /** The folder or file that lacks the changes; null when the browser only keeps the dashboard. */
  unsavedTo: string | null;
  onCancel: () => void;
  onDiscard: () => void;
  onExport: () => void;
}

const WORDS = {
  open: {
    title: 'Open another dashboard?',
    doing: 'opening another one',
    verb: 'open',
    Verb: 'Open',
  },
  create: {
    title: 'Create a new dashboard?',
    doing: 'creating a new one',
    verb: 'create',
    Verb: 'Create',
  },
};

/** Asks before another dashboard replaces one with changes that were not exported. */
export function ReplaceDialog({ asking, action, unsavedTo, onCancel, onDiscard, onExport }: Props) {
  const { title, doing, verb, Verb } = WORDS[action];
  return (
    <Modal
      opened={asking}
      onClose={onCancel}
      title={title}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      <Stack>
        <Text>
          The dashboard you have open has changes that{' '}
          {unsavedTo === null
            ? 'you have not exported'
            : `are not saved to “${unsavedTo}” and that you have not exported`}
          . The editor keeps only one dashboard, so {doing} loses them.
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button variant="default" onClick={onDiscard}>
            {Verb} without exporting
          </Button>
          <Button onClick={onExport}>Export and {verb}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
