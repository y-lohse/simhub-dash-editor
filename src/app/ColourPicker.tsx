import { ColorPicker } from '@mantine/core';
import { useReducer } from 'react';
import { flushSync } from 'react-dom';
import { fromPickerColor, pickerColor } from './picker-color';

interface Props {
  /** The `#AARRGGBB` colour; empty when there is none. */
  color: string;
  onPick: (color: string) => void;
}

/** The colour picker, with transparency. */
export function ColourPicker({ color, onPick }: Props) {
  const [, render] = useReducer((count: number) => count + 1, 0);
  return (
    <ColorPicker
      format="hexa"
      saturationLabel="Saturation and brightness"
      hueLabel="Hue"
      alphaLabel="Opacity"
      // The sliders take a new value over in an effect, and count an arrow key from the old one
      // until that has been drawn: a key that was already waiting would be lost. A render forced
      // before the slider reads the key runs what is pending.
      onKeyDownCapture={() => {
        flushSync(render);
      }}
      value={pickerColor(color)}
      onChange={(value) => {
        const next = fromPickerColor(value);
        if (next !== undefined) onPick(next);
      }}
    />
  );
}
