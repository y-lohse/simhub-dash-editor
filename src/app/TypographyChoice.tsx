import { ActionIcon, Menu, SegmentedControl, Text, VisuallyHidden } from '@mantine/core';
import type { SettingValue } from '../model/item-settings';
import type { FieldValue } from './field-value';
import type { Setting } from './setting-table';

const icons = {
  HorizontalAlignment: [
    'M3 4h14M3 8h9M3 12h14M3 16h9',
    'M3 4h14M6 8h8M3 12h14M6 16h8',
    'M3 4h14M8 8h9M3 12h14M8 16h9',
  ],
  VerticalAlignment: [
    'M3 3h14M10 17V6m-4 4 4-4 4 4',
    'M3 10h14M10 1v6m-3-3 3 3 3-3M10 19v-6m-3 3 3-3 3 3',
    'M3 17h14M10 3v11m-4-4 4 4 4-4',
  ],
};

export function TypographyChoice({
  setting,
  shown,
  onChoose,
}: {
  setting: Setting & { control: 'choice' };
  shown: FieldValue;
  onChoose: (value: SettingValue) => void;
}) {
  const { key, label, options } = setting;
  const { value, mixed } = shown;
  const style = String(value).toLowerCase();
  const oblique = style === 'oblique';
  const pressed = style === 'italic' || oblique;
  const unknown =
    value !== null && !options.some((option) => String(option.value).toLowerCase() === style);
  return (
    <>
      {key === 'HorizontalAlignment' || key === 'VerticalAlignment' ? (
        <SegmentedControl
          fullWidth
          size="xs"
          color="blue"
          aria-label={label}
          title={mixed ? 'Mixed' : label}
          value={String(value)}
          styles={{
            label: { padding: '3px 0' },
            innerLabel: { display: 'flex', justifyContent: 'center' },
          }}
          data={options.map((option, i) => ({
            value: String(option.value),
            label: (
              <>
                <VisuallyHidden>{option.label}</VisuallyHidden>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                >
                  <title>{mixed ? 'Mixed' : option.label}</title>
                  <path d={icons[key][i]} />
                </svg>
              </>
            ),
          }))}
          onChange={(next) => {
            onChoose(Number(next));
          }}
        />
      ) : (
        <ActionIcon.Group>
          <ActionIcon
            size={30}
            style={{ flex: 1 }}
            aria-label="Italic"
            aria-description={mixed ? 'Mixed' : oblique ? 'Oblique' : undefined}
            aria-pressed={pressed}
            title={mixed ? 'Mixed' : oblique ? 'Oblique' : 'Italic'}
            variant={pressed ? 'filled' : 'default'}
            onClick={() => {
              onChoose(pressed ? 'Normal' : 'Italic');
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              aria-hidden="true"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M8 3h9M3 17h9M13 3 7 17" />
            </svg>
          </ActionIcon>
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon
                size={30}
                variant="default"
                aria-label="Style"
                title={mixed ? 'Mixed' : 'Style'}
              >
                ▾
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                leftSection={oblique ? '✓' : null}
                onClick={() => {
                  onChoose('Oblique');
                }}
              >
                Oblique
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </ActionIcon.Group>
      )}
      {unknown && (
        <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
          {String(value)}
        </Text>
      )}
    </>
  );
}
