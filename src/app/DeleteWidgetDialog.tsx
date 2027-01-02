import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { widgetUsesNotice, type WidgetUses } from '../model/widget-uses';

/** A widget about to be deleted, and what still uses it. */
export interface DeletedWidget extends WidgetUses {
  readonly fileName: string;
}

interface Props {
  /** Null for no question. */
  asking: DeletedWidget | null;
  onCancel: () => void;
  onDelete: () => void;
}

/** Asks before a widget goes that items still show. */
export function DeleteWidgetDialog({ asking, onCancel, onDelete }: Props) {
  // Kept while the dialog closes, so that its words stay.
  const [shown, setShown] = useState(asking);
  if (asking !== null && asking !== shown) setShown(asking);
  return (
    <Modal
      opened={asking !== null}
      onClose={onCancel}
      title={`Delete ${shown?.fileName ?? ''}?`}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
    >
      <Stack>
        <Text style={{ overflowWrap: 'anywhere' }}>
          {shown === null ? '' : widgetUsesNotice(shown)}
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
