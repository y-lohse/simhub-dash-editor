import { Alert } from '@mantine/core';

/** What an action on the items could not do as asked. */
export function ItemNotice({ text, onClose }: { text: string | null; onClose: () => void }) {
  if (text === null) return null;
  // An alert, which a screen reader announces as it appears.
  return (
    <Alert
      mah="60%"
      style={{ overflow: 'auto', pointerEvents: 'auto' }}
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
