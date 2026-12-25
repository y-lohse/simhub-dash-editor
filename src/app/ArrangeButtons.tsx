import { Button, SimpleGrid, Stack, Text, Tooltip, VisuallyHidden } from '@mantine/core';
import { memo, useId } from 'react';
import type { Arrangement } from './align-items';
import { ARRANGE_LETTERS, arrangeShortcutLabel } from './arrange-shortcuts';
import type { ArrangeRefusals } from './use-arrange';
import { platformOf } from './use-history-keys';

interface ButtonText {
  readonly arrangement: Arrangement;
  readonly label: string;
  /** The line things are put on and the things, as two rectangles, in a 16 × 16 drawing. */
  readonly icon: string;
}

const ROWS: readonly { title: string; buttons: readonly ButtonText[] }[] = [
  {
    title: 'Align',
    buttons: [
      { arrangement: 'left', label: 'Left', icon: 'M1 1h1v14H1z M4 3h10v3H4z M4 10h6v3H4z' },
      { arrangement: 'centre', label: 'Centre', icon: 'M7.5 1h1v14h-1z M3 3h10v3H3z M5 10h6v3H5z' },
      { arrangement: 'right', label: 'Right', icon: 'M14 1h1v14h-1z M2 3h10v3H2z M6 10h6v3H6z' },
      { arrangement: 'top', label: 'Top', icon: 'M1 1h14v1H1z M3 4h3v10H3z M10 4h3v6h-3z' },
      { arrangement: 'middle', label: 'Middle', icon: 'M1 7.5h14v1H1z M3 3h3v10H3z M10 5h3v6h-3z' },
      { arrangement: 'bottom', label: 'Bottom', icon: 'M1 14h14v1H1z M3 2h3v10H3z M10 6h3v6h-3z' },
    ],
  },
  {
    title: 'Distribute',
    buttons: [
      {
        arrangement: 'horizontally',
        label: 'Horizontally',
        icon: 'M1 1h1v14H1z M14 1h1v14h-1z M6 4h4v8H6z',
      },
      {
        arrangement: 'vertically',
        label: 'Vertically',
        icon: 'M1 1h14v1H1z M1 14h14v1H1z M4 6h8v4H4z',
      },
    ],
  },
];

interface Props {
  refusals: ArrangeRefusals;
  onArrange: (arrangement: Arrangement) => void;
}

/** Above the properties: lines up and spaces out the selected items. */
export const ArrangeButtons = memo(
  Buttons,
  (a, b) =>
    a.onArrange === b.onArrange &&
    ROWS.every(({ buttons }) =>
      buttons.every(({ arrangement }) => a.refusals[arrangement] === b.refusals[arrangement]),
    ),
);

function Buttons({ refusals, onArrange }: Props) {
  const platform = platformOf(navigator.userAgent);
  const id = useId();
  return (
    <Stack gap={6} mb="md">
      {ROWS.map(({ title, buttons }) => (
        <Stack key={title} gap={4} role="group" aria-label={title}>
          <Text size="xs" fw={600}>
            {title}
          </Text>
          {/* Aligning across the screen above aligning down it. */}
          <SimpleGrid cols={buttons.length === 2 ? 2 : 3} spacing={4} verticalSpacing={4}>
            {buttons.map(({ arrangement, label, icon }) => {
              const refusal = refusals[arrangement];
              const letter = ARRANGE_LETTERS[arrangement];
              const name = `${title} ${label.toLowerCase()}`;
              const shortcut =
                letter === undefined ? '' : ` (${arrangeShortcutLabel(letter, platform)})`;
              const described = `${id}-${arrangement}`;
              return (
                <Tooltip
                  key={arrangement}
                  label={refusal ?? `${name}${shortcut}`}
                  multiline
                  maw={260}
                  events={{ hover: true, focus: true, touch: true }}
                >
                  {/* Not `disabled`: it must still take the focus and the pointer to say why. */}
                  <Button
                    size="compact-sm"
                    variant="default"
                    aria-label={name}
                    aria-disabled={refusal !== null}
                    data-disabled={refusal !== null || undefined}
                    aria-describedby={refusal === null ? undefined : described}
                    {...(letter === undefined ? {} : { 'aria-keyshortcuts': `Alt+${letter}` })}
                    leftSection={
                      <svg aria-hidden width={16} height={16} fill="currentColor">
                        <path d={icon} />
                      </svg>
                    }
                    onClick={() => {
                      if (refusal === null) onArrange(arrangement);
                    }}
                  >
                    {label}
                    {refusal !== null && (
                      <VisuallyHidden id={described} aria-hidden>
                        {refusal}
                      </VisuallyHidden>
                    )}
                  </Button>
                </Tooltip>
              );
            })}
          </SimpleGrid>
        </Stack>
      ))}
    </Stack>
  );
}
