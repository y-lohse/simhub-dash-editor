import { ColorPicker } from '@mantine/core';
import { fromPickerColor, pickerColor } from './picker-color';

interface Props {
  /** The `#AARRGGBB` colour; empty when there is none. */
  color: string;
  onPick: (color: string) => void;
}

/** The colour picker, with transparency. */
export function ColourPicker({ color, onPick }: Props) {
  return (
    <ColorPicker
      format="hexa"
      saturationLabel="Saturation and brightness"
      hueLabel="Hue"
      alphaLabel="Opacity"
      value={pickerColor(color)}
      onChange={(value) => {
        const next = fromPickerColor(value);
        if (next !== undefined) onPick(next);
      }}
    />
  );
}
