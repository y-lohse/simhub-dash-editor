import { NativeSelect, type NativeSelectProps } from '@mantine/core';
import type { SettingValue } from '../model/item-settings';
import type { Option } from './setting-table';

export interface ChoiceProps {
  id: string;
  label: string;
  options: readonly Option[];
  /** Shown as it is when it is none of the options; null for none. */
  value: SettingValue | null;
  /** What to show for none. */
  missing: string;
  styles: NativeSelectProps['styles'];
  onChoose: (value: SettingValue) => void;
}

export function ChoiceField({ id, label, options, value, missing, styles, onChoose }: ChoiceProps) {
  const chosen = options.findIndex((option) => option.value === value);
  const unlisted = value !== null && chosen < 0;
  return (
    <NativeSelect
      id={id}
      size="xs"
      aria-label={label}
      styles={styles}
      value={unlisted ? -2 : chosen}
      data={[
        ...(value === null ? [{ value: '-1', label: missing, disabled: true }] : []),
        ...(unlisted ? [{ value: '-2', label: String(value) }] : []),
        ...options.map(({ label: name, disabled }, index) => ({
          value: String(index),
          label: name,
          disabled: disabled ?? false,
        })),
      ]}
      onChange={(event) => {
        const option = options[Number(event.currentTarget.value)];
        if (option !== undefined) onChoose(option.value);
      }}
    />
  );
}
