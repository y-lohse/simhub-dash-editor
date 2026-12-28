import { Box, type TextInputProps } from '@mantine/core';
import { flushSync } from 'react-dom';
import type { SettingValue } from '../model/item-settings';
import { DraftField } from './DraftField';
import type { FieldValue } from './field-value';
import { limited } from './setting-step';
import type { NumberControl } from './setting-table';
import { typedNumber } from './typed-number';
import type { SettingEdit } from './use-setting-edit';
import { WithSlider } from './WithSlider';

interface Props {
  id: string;
  label: string;
  setting: NumberControl;
  shown: FieldValue;
  several: boolean;
  edit: SettingEdit;
  input: Pick<TextInputProps, 'placeholder' | 'styles'>;
}

/** A number of the property panel, typed or stepped, an opacity also with a slider. */
export function NumberSettingField({ id, label, setting, shown, several, edit, input }: Props) {
  const accept = (typed: SettingValue) => {
    const asked = typedNumber(String(typed), several);
    if (asked === undefined) return;
    if ('by' in asked) edit.add(asked.by, 'now');
    else edit.write(limited(setting, asked.to));
  };
  const number = (
    <DraftField
      id={id}
      label={label}
      text={shown.value === null ? '' : String(shown.value)}
      refusal="Not a number or a sum"
      parse={(typed) => (typedNumber(typed, several) === undefined ? undefined : typed)}
      onStart={edit.start}
      onAccept={accept}
      onCancel={edit.restore}
      onStep={(steps, typed) => {
        if (typed !== undefined) accept(typed);
        // From each item's own value as it is by then, so that no press is lost.
        edit.add(steps * (setting.step ?? 1), 'now');
      }}
      input={{
        ...input,
        ...(several
          ? { title: 'Type +10 to add 10 to each item’s own value, +-10 to take 10 away' }
          : {}),
      }}
    />
  );
  const { slider, min, max } = setting;
  if (slider !== true) return number;

  return (
    <WithSlider
      slider={{
        min,
        max,
        // Where the values differ the thumb is at the first one's until it is used.
        value: typeof shown.first === 'number' ? shown.first : max,
        thumbLabel: `${label} slider${shown.mixed ? ', mixed' : ''}`,
        'data-own-esc': true,
        onChange: (value) => {
          // As in `DraftField`: a key already waiting would count from the old value.
          flushSync(() => {
            edit.write(value);
          });
        },
        // Each drag is a step of its own; the keys of one visit are one.
        onPointerDownCapture: edit.start,
        onFocus: (event) => {
          // Not from one part of the slider to another, which happens in the middle of a drag.
          if (!event.currentTarget.contains(event.relatedTarget)) edit.start();
        },
        onKeyDown: (event) => {
          if (event.key !== 'Escape') return;
          // The canvas has its own use for Esc.
          event.preventDefault();
          event.stopPropagation();
          edit.restore();
        },
      }}
    >
      <Box w={56} style={{ flexShrink: 0 }}>
        {number}
      </Box>
    </WithSlider>
  );
}
