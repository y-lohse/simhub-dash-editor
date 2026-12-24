import { Button, Group, Modal, Stack, Text } from '@mantine/core';

interface Props {
  /** The number of formulas with errors; 0 closes the warning. */
  errors: number;
  onCancel: () => void;
  onExport: () => void;
}

/** Asks before exporting a dashboard whose formulas SimHub cannot read. */
export function ExportWarning({ errors, onCancel, onExport }: Props) {
  return (
    <Modal
      opened={errors > 0}
      onClose={onCancel}
      title="Export with formula errors?"
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
    >
      <Stack>
        <Text>
          {errors === 1 ? '1 formula has an error' : `${String(errors)} formulas have errors`}.
          SimHub will not be able to compute {errors === 1 ? 'it' : 'them'}. The export keeps{' '}
          {errors === 1 ? 'it' : 'them'} as written.
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onCancel} data-autofocus>
            Cancel
          </Button>
          <Button onClick={onExport}>Export anyway</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
