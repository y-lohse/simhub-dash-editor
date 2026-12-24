import { Autocomplete, Text, type AutocompleteProps } from '@mantine/core';
import { useContext, useState } from 'react';
import { fontFamilyOf } from '../renderer/font-resolution';
import { FontsContext } from './font-context';

interface Props {
  id: string;
  label: string;
  /** The font's name; empty when there is none. */
  text: string;
  onStart: () => void;
  onAccept: (name: string) => void;
  onCancel: () => void;
  input: Pick<AutocompleteProps, 'placeholder' | 'styles'>;
}

/**
 * The dashboard's fonts, each drawn in itself, and any other name typed in: written when picked, on
 * Enter and on leaving the field. Under it, why text with this name is not drawn in that font.
 */
export function FontField({ id, label, text, onStart, onAccept, onCancel, input }: Props) {
  const fonts = useContext(FontsContext);
  const [draft, setDraft] = useState<{ typed: string; over: string } | null>(null);
  const [opened, setOpened] = useState(false);
  if (draft !== null && draft.over !== text) setDraft(null);
  const typed = draft?.over === text ? draft.typed : null;
  const accept = () => {
    if (typed === null || typed === text) return;
    setDraft(null);
    onAccept(typed);
  };
  const problems = fonts === null ? [] : fontFamilyOf(text, fonts.families).problems;

  return (
    <>
      <Autocomplete
        {...input}
        id={id}
        size="xs"
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        data={[...(fonts?.families.values() ?? [])].sort((a, b) => a.localeCompare(b))}
        // All fonts, also while the field holds a name.
        filter={({ options }) => options}
        renderOption={({ option }) => (
          <span
            style={{
              fontFamily:
                fonts === null ? undefined : fontFamilyOf(option.value, fonts.families).family,
            }}
          >
            {option.value}
          </span>
        )}
        value={typed ?? text}
        dropdownOpened={opened}
        onDropdownOpen={() => {
          setOpened(true);
        }}
        onDropdownClose={() => {
          setOpened(false);
        }}
        onChange={(value) => {
          setDraft({ typed: value, over: text });
        }}
        onOptionSubmit={(value) => {
          setDraft(null);
          onAccept(value);
        }}
        onFocus={onStart}
        onBlur={() => {
          accept();
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            accept();
            setOpened(false);
          } else if (event.key === 'Escape') {
            // The canvas has its own use for Esc.
            event.preventDefault();
            event.stopPropagation();
            setDraft(null);
            setOpened(false);
            onCancel();
          }
        }}
      />
      {problems.map((problem) => (
        <Text key={problem} size="xs" c="yellow" style={{ overflowWrap: 'anywhere' }}>
          This text has {problem}.
        </Text>
      ))}
    </>
  );
}
