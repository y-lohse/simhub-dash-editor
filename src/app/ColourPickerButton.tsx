import { ActionIcon, ColorSwatch, Popover } from '@mantine/core';
import { useState, type KeyboardEvent } from 'react';
import { ColourPicker } from './ColourPicker';
import { pickerColor } from './picker-color';

interface Props {
  label: string;
  /** The `#AARRGGBB` colour; empty when there is none. */
  color: string;
  /** The colour the picker starts from. */
  pickFrom: string;
  onStart: () => void;
  onPick: (color: string) => void;
  onCancel: () => void;
}

/** A swatch opening a colour picker with transparency; all picked while it is open is one step. */
export function ColourPickerButton({ label, color, pickFrom, onStart, onPick, onCancel }: Props) {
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
        <ColourPicker color={pickFrom} onPick={onPick} />
      </Popover.Dropdown>
    </Popover>
  );
}
