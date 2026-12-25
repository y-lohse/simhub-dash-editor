import { Popover } from '@mantine/core';
import { ColourPicker } from './ColourPicker';
import type { ShownPicker } from './colour-picking';

interface Props {
  shown: ShownPicker;
  onPick: (color: string) => void;
  /** `keep` is false to take back all that was picked; `toText` to give the text the focus. */
  onEnd: (keep: boolean, toText: boolean) => void;
}

/** The colour picker at a place of the formula's text. */
export function FormulaColourPicker({ shown, onPick, onEnd }: Props) {
  const { left, top, width, height } = shown.anchor;
  return (
    // Mantine's own Esc would close before the colour is put back.
    <Popover
      opened
      onChange={(opened) => {
        if (!opened) onEnd(true, false);
      }}
      closeOnEscape={false}
      trapFocus
      position="bottom-start"
      withArrow
      shadow="md"
    >
      <Popover.Target>
        <div style={{ position: 'fixed', left, top, width, height, pointerEvents: 'none' }} />
      </Popover.Target>
      <Popover.Dropdown
        p="xs"
        aria-label="Colour picker"
        aria-labelledby={undefined}
        // Keys such as Delete are the picker's, not the selected item's.
        data-own-keys
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key !== 'Escape' && event.key !== 'Enter') return;
          event.preventDefault();
          onEnd(event.key === 'Enter', true);
        }}
      >
        <ColourPicker color={shown.color} onPick={onPick} />
      </Popover.Dropdown>
    </Popover>
  );
}
