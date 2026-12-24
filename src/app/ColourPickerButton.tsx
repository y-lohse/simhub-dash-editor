import { ActionIcon, ColorPicker, ColorSwatch, Popover } from '@mantine/core';
import { useState, type KeyboardEvent } from 'react';
import { fromPickerColor, pickerColor } from './picker-color';

interface Props {
  label: string;
  /** The `#AARRGGBB` colour; empty when there is none. */
  color: string;
  onStart: () => void;
  onPick: (color: string) => void;
  onCancel: () => void;
}

/** A swatch opening a colour picker with transparency; all picked while it is open is one step. */
export function ColourPickerButton({ label, color, onStart, onPick, onCancel }: Props) {
  const [opened, setOpened] = useState(false);
  const picked = pickerColor(color);
  const onKeyDown = (event: KeyboardEvent) => {
    // The canvas has keys of its own, such as S.
    event.stopPropagation();
    if (event.key !== 'Escape' || !opened) return;
    event.preventDefault();
    onCancel();
    setOpened(false);
  };

  return (
    // Mantine's own Esc would close before the colour is put back.
    <Popover
      opened={opened}
      onChange={setOpened}
      closeOnEscape={false}
      position="bottom-start"
      withArrow
      shadow="md"
    >
      <Popover.Target>
        <ActionIcon
          variant="transparent"
          size="sm"
          aria-label={`Pick ${label.toLowerCase()}`}
          onClick={() => {
            if (!opened) onStart();
            setOpened(!opened);
          }}
          onKeyDown={onKeyDown}
        >
          <ColorSwatch component="span" color={picked} size={16} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p="xs" onKeyDown={onKeyDown}>
        <ColorPicker
          format="hexa"
          saturationLabel="Saturation and brightness"
          hueLabel="Hue"
          alphaLabel="Opacity"
          value={picked}
          onChange={(value) => {
            const next = fromPickerColor(value);
            if (next !== undefined) onPick(next);
          }}
        />
      </Popover.Dropdown>
    </Popover>
  );
}
