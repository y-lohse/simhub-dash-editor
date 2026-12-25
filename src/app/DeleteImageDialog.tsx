import { Button, Group, List, Modal, ScrollArea, Stack, Text } from '@mantine/core';
import type { DashboardImage } from '../model/edit-images';

interface Props {
  /** The image in use that is to be deleted; null while there is no question. */
  image: DashboardImage | null;
  onCancel: () => void;
  onDelete: () => void;
}

/** Asks before an image that is used goes. */
export function DeleteImageDialog({ image, onCancel, onDelete }: Props) {
  const formulas = image?.uses.some((use) => use.formula) === true;
  return (
    <Modal
      opened={image !== null}
      onClose={onCancel}
      title={`Delete “${image?.name ?? ''}”?`}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      <Stack>
        <Text>It is used here:</Text>
        <ScrollArea.Autosize mah="40vh">
          <List size="sm" aria-label="Uses">
            {image?.uses.map((use, index) => (
              <List.Item key={index} style={{ overflowWrap: 'anywhere' }}>
                {use.place}
              </List.Item>
            ))}
          </List>
        </ScrollArea.Autosize>
        <Text>
          The settings that show it will have no image.
          {formulas && ' Formulas that write its name stay as they are.'}
        </Text>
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
