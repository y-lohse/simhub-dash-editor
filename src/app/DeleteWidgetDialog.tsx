import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';

/** A widget about to be deleted, and what still uses it. */
export interface DeletedWidget {
  readonly fileName: string;
  /** How many items name it. */
  readonly uses: number;
  /** How many items, of all widgets, get their file from a formula. */
  readonly byFormula: number;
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
        <Text style={{ overflowWrap: 'anywhere' }}>{shown === null ? '' : question(shown)}</Text>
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

function question({ uses, byFormula }: DeletedWidget): string {
  const parts: string[] = [];
  if (uses > 0) {
    parts.push(
      uses === 1
        ? 'One item uses this widget. It stays, with a placeholder for the missing widget.'
        : `${String(uses)} items use this widget. They stay, with a placeholder for the missing widget.`,
    );
  }
  if (byFormula > 0) {
    parts.push(
      byFormula === 1
        ? 'A formula chooses the widget of one item, and may choose this one.'
        : `Formulas choose the widget of ${String(byFormula)} items, and may choose this one.`,
    );
  }
  return parts.join(' ');
}
