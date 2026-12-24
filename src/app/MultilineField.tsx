import { Textarea, type TextareaProps } from '@mantine/core';
import { useState } from 'react';
import { textareaText, withLineEndingsOf } from './line-endings';

interface Props {
  id: string;
  label: string;
  /** The value the field shows while nothing is being typed. */
  text: string;
  onStart: () => void;
  onAccept: (value: string) => void;
  onCancel: () => void;
  input: Pick<TextareaProps, 'placeholder' | 'styles'>;
}

/**
 * A field of several lines: Enter makes a new line, leaving the field writes, and Esc brings back
 * the value from before it was entered. A value changed from elsewhere replaces what was typed.
 */
export function MultilineField({ id, label, text, onStart, onAccept, onCancel, input }: Props) {
  const [draft, setDraft] = useState<{ typed: string; over: string } | null>(null);
  if (draft !== null && draft.over !== text) setDraft(null);
  const typed = draft?.over === text ? draft.typed : null;

  return (
    <Textarea
      {...input}
      id={id}
      size="xs"
      aria-label={label}
      autoComplete="off"
      spellCheck={false}
      autosize
      minRows={2}
      maxRows={8}
      value={typed ?? textareaText(text)}
      onChange={(event) => {
        setDraft({ typed: event.currentTarget.value, over: text });
      }}
      onFocus={onStart}
      onBlur={() => {
        setDraft(null);
        // Also an edit taken back by hand writes nothing, so the line breaks stay as they are.
        if (typed !== null && typed !== textareaText(text)) {
          onAccept(withLineEndingsOf(typed, text));
        }
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.key !== 'Escape') return;
        // The canvas has its own use for Esc.
        event.preventDefault();
        event.stopPropagation();
        setDraft(null);
        onCancel();
      }}
    />
  );
}
