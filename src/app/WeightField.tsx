import { Text } from '@mantine/core';
import { useContext } from 'react';
import type { Item } from '../model/dashboard';
import { settingState } from '../model/item-settings';
import { hasWeight } from '../renderer/font-resolution';
import { ChoiceField, type ChoiceProps } from './ChoiceField';
import { FontsContext } from './font-context';

/** A choice of font weights, those of the items' font marked when they share one. */
export function WeightField({
  items,
  options,
  ...choice
}: ChoiceProps & { items: readonly Item[] }) {
  const fonts = useContext(FontsContext);
  const names = new Set(
    items.map((item) => {
      const font = settingState(item, 'Font');
      return font.state === 'set' && typeof font.value === 'string' ? font.value.toLowerCase() : '';
    }),
  );
  const [name = ''] = names;
  const faces = names.size === 1 ? fonts?.weights.get(name) : undefined;
  return (
    <>
      <ChoiceField
        {...choice}
        options={options.map((option) =>
          faces !== undefined && hasWeight(faces, String(option.value))
            ? { ...option, label: `${option.label} ✓` }
            : option,
        )}
      />
      {faces !== undefined && (
        <Text size="xs" c="dimmed">
          ✓ marks the weights of this font.
        </Text>
      )}
    </>
  );
}
