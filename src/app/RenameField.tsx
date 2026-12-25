import { TextInput } from '@mantine/core';
import { useRef, useState } from 'react';

interface Props {
  /** The current name; empty when there is none. */
  name: string;
  label: string;
  /** Why an empty name is refused; null when it is allowed. */
  emptyRefusal: string | null;
  /** Why another name is refused, where some are; null when it is allowed. */
  problem?: (name: string) => string | null;
  onAccept: (name: string) => void;
  /** The field is done, after `onAccept` if it accepted; `byKey` says a key closed it. */
  onClose: (byKey: boolean) => void;
}

/** A name being edited in place: Enter or leaving the field accepts it, Esc cancels. */
export function RenameField({
  name,
  label,
  emptyRefusal,
  problem = () => null,
  onAccept,
  onClose,
}: Props) {
  const [draft, setDraft] = useState(name);
  const [refused, setRefused] = useState(false);
  // Closing by key moves the focus, which makes the field blur once more.
  const closed = useRef(false);
  const refusal =
    draft === name
      ? null
      : draft.trim() === '' && emptyRefusal !== null
        ? emptyRefusal
        : problem(draft);
  const acceptable = refusal === null;
  const close = (byKey: boolean) => {
    closed.current = true;
    onClose(byKey);
  };

  return (
    <TextInput
      size="xs"
      style={{ flex: 1, minWidth: 0 }}
      autoFocus
      aria-label={label}
      value={draft}
      error={refused ? refusal : null}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
      }}
      onFocus={(event) => {
        event.currentTarget.select();
      }}
      onBlur={() => {
        if (closed.current) return;
        if (acceptable) onAccept(draft);
        close(false);
      }}
      onKeyDown={(event) => {
        // The rows and the page around the field have keys of their own.
        event.stopPropagation();
        // Enter and Esc also end the composition of a character.
        if (event.nativeEvent.isComposing) return;
        if (event.key !== 'Escape' && event.key !== 'Enter') return;
        // Closing moves the focus to a button, which the same key press would then click.
        event.preventDefault();
        if (event.key === 'Escape') {
          close(true);
        } else if (acceptable) {
          onAccept(draft);
          close(true);
        } else {
          setRefused(true);
        }
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
      // The browser's own menu, not the items'.
      onContextMenu={(event) => {
        event.stopPropagation();
      }}
      styles={{ input: { userSelect: 'text' } }}
    />
  );
}
