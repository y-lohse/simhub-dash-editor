import { Button, Group, Modal, Stack, Text } from '@mantine/core';

interface Props {
  asking: boolean;
  onCancel: () => void;
  onDiscard: () => void;
  onExport: () => void;
}

/** Asks before another dashboard replaces one with changes that were not exported. */
export function ReplaceDialog({ asking, onCancel, onDiscard, onExport }: Props) {
  return (
    <Modal
      opened={asking}
      onClose={onCancel}
      title="Open another dashboard?"
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      <Stack>
        <Text>
          The dashboard you have open has changes that you have not exported. The editor keeps only
          one dashboard, so opening another one loses them.
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button variant="default" onClick={onDiscard}>
            Open without exporting
          </Button>
          <Button onClick={onExport}>Export and open</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
