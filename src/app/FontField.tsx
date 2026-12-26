import { Autocomplete, Text, type AutocompleteProps } from '@mantine/core';
import { useContext, useMemo, useState } from 'react';
import { fontFamilies } from '../model/edit-fonts';
import { fontFamilyOf } from '../renderer/font-resolution';
import { FontFilesContext, FontsContext } from './font-context';
import { FontChooser } from './FontChooser';
import type { Edit } from './open-document';

interface Props {
  id: string;
  label: string;
  /** The font's name; empty when there is none. */
  text: string;
  /** What a problem with the font is said of; null when the texts have different fonts. */
  subject: 'This text has' | 'These texts have' | null;
  onStart: () => void;
  /** `prepare` adds the font to the dashboard, and belongs to the same undo step. */
  onAccept: (name: string, prepare?: Edit) => void;
  onCancel: () => void;
  input: Pick<AutocompleteProps, 'placeholder' | 'styles'>;
}

const ADD = 'Add font…';

/**
 * The dashboard's fonts, each drawn in itself, a new one, and any other name typed in: written when
 * picked, on Enter and on leaving the field. Under it, why text with this name is not drawn in that
 * font.
 */
export function FontField({ id, label, text, subject, onStart, onAccept, onCancel, input }: Props) {
  const fonts = useContext(FontsContext);
  const [draft, setDraft] = useState<{ typed: string; over: string } | null>(null);
  const [opened, setOpened] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const files = useContext(FontFilesContext);
  // What a font is called where it was chosen, when SimHub has another name for it.
  const families = useMemo(
    () => new Map(fontFamilies(files).map(({ name, family }) => [name, family])),
    [files],
  );
  if (draft !== null && draft.over !== text) setDraft(null);
  const typed = draft?.over === text ? draft.typed : null;
  const accept = () => {
    if (typed === null || typed === text) return;
    setDraft(null);
    onAccept(typed);
  };
  const problems =
    fonts === null || subject === null ? [] : fontFamilyOf(text, fonts.families).problems;

  return (
    <>
      <Autocomplete
        {...input}
        id={id}
        size="xs"
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        data={[...[...(fonts?.offered ?? [])].sort((a, b) => a.localeCompare(b)), ADD]}
        // All fonts, also while the field holds a name.
        filter={({ options }) => options}
        renderOption={({ option }) => (
          <span
            style={{
              fontFamily:
                fonts === null || option.value === ADD
                  ? undefined
                  : fontFamilyOf(option.value, fonts.families).family,
            }}
          >
            {option.value}
            {(families.get(option.value) ?? option.value) !== option.value && (
              <Text span size="xs" c="dimmed">
                {` (${families.get(option.value) ?? ''})`}
              </Text>
            )}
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
          if (value !== ADD) setDraft({ typed: value, over: text });
        }}
        onOptionSubmit={(value) => {
          setDraft(null);
          if (value === ADD) setChoosing(true);
          else onAccept(value);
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
      <FontChooser
        opened={choosing}
        files={files}
        family={null}
        applies
        onClose={() => {
          setChoosing(false);
        }}
        onChoose={(edit, name) => {
          onStart();
          onAccept(name, edit);
        }}
      />
      {problems.map((problem) => (
        <Text key={problem} size="xs" c="yellow" style={{ overflowWrap: 'anywhere' }}>
          {subject} {problem}.
        </Text>
      ))}
    </>
  );
}
