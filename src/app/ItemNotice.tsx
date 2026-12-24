import { Alert, Box } from '@mantine/core';

/** What an action on the items could not do as asked, over the bottom of the canvas. */
export function ItemNotice({ text, onClose }: { text: string | null; onClose: () => void }) {
  return (
    // Always there, so that a screen reader announces what appears in it.
    <Box
      role="status"
      pos="absolute"
      bottom={8}
      left={8}
      right={8}
      style={{ pointerEvents: 'none' }}
    >
      {text !== null && (
        <Alert
          color="yellow"
          variant="filled"
          c="black"
          withCloseButton
          closeButtonLabel="Dismiss"
          onClose={onClose}
          style={{ pointerEvents: 'auto' }}
        >
          {text}
        </Alert>
      )}
    </Box>
  );
}
