import { Button, Group, Modal, Stack, Text } from '@mantine/core';

interface Props {
  asking: boolean;
  /** The folder or file. */
  name: string;
  onChoose: (version: 'disk' | 'mine') => void;
}

/** Asks which version to keep when both the open dashboard and its files changed. */
export function ChangedOutsideDialog({ asking, name, onChoose }: Props) {
  return (
    <Modal
      opened={asking}
      // Nothing is saved until this is answered.
      onClose={() => undefined}
      withCloseButton={false}
      closeOnEscape={false}
      closeOnClickOutside={false}
      title="Changed outside the editor"
      centered
      size="lg"
    >
      <Stack>
        {/* Neither answer is focused: the question can come up while the user is typing. */}
        <Text data-autofocus tabIndex={-1} style={{ outline: 'none' }}>
          “{name}” was changed by another program, and you have changes that are not saved to it
          yet. Only one of the two versions can be kept.
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button
            variant="default"
            onClick={() => {
              onChoose('disk');
            }}
          >
            Load the version on disk
          </Button>
          <Button
            variant="default"
            onClick={() => {
              onChoose('mine');
            }}
          >
            Keep mine and overwrite
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
