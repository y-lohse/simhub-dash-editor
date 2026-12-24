import { Text } from '@mantine/core';
import { useContext } from 'react';
import type { Item } from '../model/dashboard';
import { settingState } from '../model/item-settings';
import { hasWeight } from '../renderer/font-resolution';
import { ChoiceField, type ChoiceProps } from './ChoiceField';
import { FontsContext } from './font-context';

/** A choice of font weights, those the item's font has marked. */
export function WeightField({ item, options, ...choice }: ChoiceProps & { item: Item }) {
  const fonts = useContext(FontsContext);
  const font = settingState(item, 'Font');
  const name = font.state === 'set' && typeof font.value === 'string' ? font.value : '';
  const faces = fonts?.weights.get(name.toLowerCase());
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
