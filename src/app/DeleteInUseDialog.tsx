import { Button, Group, List, Modal, ScrollArea, Stack, Text } from '@mantine/core';
import type { NameRef } from '../model/names-in-files';
import { afterDeleting } from './delete-in-use';

interface Props {
  /** What is used and to be deleted; null while there is no question. */
  used: { readonly name: string; readonly uses: readonly NameRef[] } | null;
  /** What becomes of the settings that name it. */
  gone: string;
  onCancel: () => void;
  onDelete: () => void;
}

/** Asks before an image or a font that is used goes. */
export function DeleteInUseDialog({ used, gone, onCancel, onDelete }: Props) {
  return (
    <Modal
      opened={used !== null}
      onClose={onCancel}
      title={`Delete “${used?.name ?? ''}”?`}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      <Stack>
        <Text>It is used here:</Text>
        <ScrollArea.Autosize mah="40vh">
          <List size="sm" aria-label="Uses">
            {used?.uses.map((use, index) => (
              <List.Item key={index} style={{ overflowWrap: 'anywhere' }}>
                {use.place}
              </List.Item>
            ))}
          </List>
        </ScrollArea.Autosize>
        <Text>{afterDeleting(used?.uses ?? [], gone)}</Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button color="red" onClick={onDelete}>
            Delete
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
