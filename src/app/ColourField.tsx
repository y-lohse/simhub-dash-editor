import type { TextInputProps } from '@mantine/core';
import { formatColor, parseTypedColor } from '../model/color';
import { ColourPickerButton } from './ColourPickerButton';
import { DraftField } from './DraftField';

interface Props {
  id: string;
  label: string;
  /** The `#AARRGGBB` colour; empty when there is none. */
  text: string;
  /** What the picker starts from while `text` is empty; transparent without. */
  pickFrom?: string;
  onStart: () => void;
  onAccept: (color: string) => void;
  onCancel: () => void;
  input: Pick<TextInputProps, 'placeholder' | 'styles'>;
}

/** A colour typed as `#AARRGGBB` or picked. */
export function ColourField({
  id,
  label,
  text,
  pickFrom = '',
  onStart,
  onAccept,
  onCancel,
  input,
}: Props) {
  return (
    <DraftField
      id={id}
      label={label}
      text={text}
      onStart={onStart}
      onAccept={(value) => {
        onAccept(String(value));
      }}
      onCancel={onCancel}
      refusal="Use #RRGGBB, or #AARRGGBB with transparency first"
      parse={(typed) => {
        const color = parseTypedColor(typed);
        return color === null ? undefined : formatColor(color);
      }}
      input={{
        ...input,
        leftSectionPointerEvents: 'all',
        leftSection: (
          <ColourPickerButton
            label={label}
            color={text}
            pickFrom={text === '' ? pickFrom : text}
            onStart={onStart}
            onPick={onAccept}
            onCancel={onCancel}
          />
        ),
      }}
    />
  );
}
