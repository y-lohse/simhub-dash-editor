import { Alert } from '@mantine/core';

/** What an action on the items could not do as asked, over the bottom of the canvas. */
export function ItemNotice({ text, onClose }: { text: string | null; onClose: () => void }) {
  if (text === null) return null;
  // An alert, which a screen reader announces as it appears.
  return (
    <Alert
      pos="absolute"
      bottom={8}
      left={8}
      right={8}
      mah="60%"
      style={{ overflow: 'auto' }}
      color="yellow"
      variant="filled"
      c="black"
      withCloseButton
      closeButtonLabel="Dismiss"
      onClose={onClose}
    >
      {text}
    </Alert>
  );
}
