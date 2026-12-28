import { TextInput, type TextInputProps } from '@mantine/core';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import type { SettingValue } from '../model/item-settings';

interface Props {
  id: string;
  label: string;
  /** The value the field shows while nothing is being typed. */
  text: string;
  /** The value typed text stands for; undefined when it is not one. */
  parse: (typed: string) => SettingValue | undefined;
  /** What is shown under text `parse` does not accept. */
  refusal: string | ((typed: string) => string);
  onStart: () => void;
  onAccept: (value: SettingValue) => void;
  onCancel: () => void;
  /**
   * For a number: makes Up and Down change it, by one step or with Shift by ten. `typed` is the
   * value of text not yet accepted.
   */
  onStep?: (steps: number, typed: SettingValue | undefined) => void;
  input: Pick<
    TextInputProps,
    'placeholder' | 'styles' | 'title' | 'leftSection' | 'leftSectionPointerEvents'
  >;
}

/**
 * A text field that writes on Enter and on leaving it, and only what `parse` accepts. Esc brings
 * back the value from before the field was entered. A value changed from elsewhere replaces what
 * was typed.
 */
export function DraftField({
  id,
  label,
  text,
  parse,
  refusal,
  onStart,
  onAccept,
  onCancel,
  onStep,
  input,
}: Props) {
  const [draft, setDraft] = useState<{ typed: string; over: string } | null>(null);
  if (draft !== null && draft.over !== text) setDraft(null);
  const typed = draft?.over === text ? draft.typed : null;
  const accept = () => {
    if (typed === null || typed === text) return;
    const value = parse(typed);
    if (value === undefined) return;
    setDraft(null);
    onAccept(value);
  };

  return (
    <TextInput
      {...input}
      id={id}
      size="xs"
      aria-label={label}
      autoComplete="off"
      spellCheck={false}
      value={typed ?? text}
      error={
        typed !== null && typed !== text && parse(typed) === undefined
          ? typeof refusal === 'string'
            ? refusal
            : refusal(typed)
          : null
      }
      onChange={(event) => {
        setDraft({ typed: event.currentTarget.value, over: text });
      }}
      onFocus={onStart}
      onBlur={() => {
        accept();
        setDraft(null);
      }}
      onKeyDown={(event) => {
        // Enter and Esc also end the composition of a character.
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') accept();
        else if (
          onStep !== undefined &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
          // Those are the browser's.
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey
        ) {
          // The caret stays where it is.
          event.preventDefault();
          const pending = typed === null || typed === text ? undefined : parse(typed);
          if (pending === undefined && typed !== null && typed !== text) return;
          const steps = event.shiftKey ? 10 : 1;
          // Drawn before the next press is handled, which may already be waiting and would else
          // step from the old value.
          flushSync(() => {
            setDraft(null);
            onStep(event.key === 'ArrowUp' ? steps : -steps, pending);
          });
        } else if (event.key === 'Escape') {
          // The canvas has its own use for Esc.
          event.preventDefault();
          event.stopPropagation();
          setDraft(null);
          onCancel();
        }
      }}
    />
  );
}
