import { Button, Chip, Group, Stack, Text } from '@mantine/core';
import { useState, type KeyboardEvent } from 'react';
import {
  setActions,
  toButtonAction,
  withAction,
  withSimulatedKey,
  type ButtonAction,
  type RecordedKey,
} from '../model/button-item';
import type { ButtonItem, SimulatedKey } from '../model/dashboard';
import { ChoiceField } from './ChoiceField';
import { keyCombination, pressedSimulatedKey } from './key-names';
import { CONTROL_OFFSET, FieldRow } from './FieldRow';
import type { Option } from './setting-table';
import type { ActionPick } from './use-action-pick';
import type { SettingEdit } from './use-setting-edit';

const OPTIONS: (Option & { value: ButtonAction })[] = [
  { value: 'none', label: 'None' },
  { value: 'simhub', label: 'SimHub action' },
  { value: 'input', label: 'Input name' },
  { value: 'role', label: 'Controller role' },
  { value: 'key', label: 'Key press' },
];

const HELD = ['Ctrl', 'Alt', 'Shift', 'Win'] as const;

/** Keys that leave the recorder when pressed, and so are picked with a button. */
const PICKED = [
  { name: 'Tab', code: 9 },
  { name: 'Esc', code: 27 },
] as const;

/**
 * The button's action, one choice, with the key of a key press. The names of the others are
 * settings of their own.
 */
export function ActionField({
  items,
  id,
  choice,
  onPick,
  edit,
}: {
  /** The buttons, at least one. */
  items: readonly ButtonItem[];
  id: string;
  edit: SettingEdit;
} & ActionPick) {
  const sets = items.map(({ props }) => setActions(props));
  const several = items.length > 1;
  const change = (update: (button: ButtonItem) => ButtonItem) => {
    edit.start();
    edit.change((current) => (current.kind === 'ButtonItem' ? update(current) : current));
  };
  const note = [
    ...(sets.some((set) => set.length > 1)
      ? [
          `${several ? 'Some do several of these.' : 'It does all of these.'} Choosing one here keeps only that one.`,
        ]
      : []),
    ...(items.some(({ props }) => 'Behavior' in props)
      ? [
          `${several ? 'Some also have' : 'It also has'} a built-in behaviour, such as changing screen, which is kept as it is.`,
        ]
      : []),
  ].join(' ');
  const [stored, ...otherKeys] = items.map(({ props }) => props.SimulatedKeyV2);
  const mixedKeys = otherKeys.some((key) => keyCombination(key) !== keyCombination(stored));
  return (
    <Stack gap={6}>
      <FieldRow
        untouched={false}
        label={
          <Text component="label" htmlFor={id} size="xs">
            Action
          </Text>
        }
        note={note === '' ? null : note}
        control={
          <ChoiceField
            id={id}
            label="Action"
            options={OPTIONS}
            value={choice}
            missing="Mixed"
            styles={{ input: {} }}
            onChoose={(value) => {
              const action = toButtonAction(String(value));
              onPick(action);
              change((button) => withAction(button, action));
            }}
          />
        }
        extra={null}
        reset={null}
      />
      {(choice === 'key' || sets.every((set) => set.includes('key'))) && (
        <KeyRow
          stored={mixedKeys ? undefined : stored}
          mixed={mixedKeys}
          onRecord={(key) => {
            change((button) => withSimulatedKey(button, key));
          }}
        />
      )}
    </Stack>
  );
}

function KeyRow({
  stored,
  mixed,
  onRecord,
}: {
  stored: SimulatedKey | undefined;
  /** The buttons have different keys, and `stored` is none of them. */
  mixed: boolean;
  onRecord: (key: RecordedKey) => void;
}) {
  const [recording, setRecording] = useState(false);
  const code = stored?.KeyCode ?? 0;
  const held: string[] = HELD.filter((name) => stored?.[name] === true);
  const current: RecordedKey = {
    KeyCode: code,
    Win: stored?.Win === true,
    Ctrl: stored?.Ctrl === true,
    Alt: stored?.Alt === true,
    Shift: stored?.Shift === true,
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!recording) return;
    // Tab goes on to move the focus, so that the field can always be left.
    if (event.key === 'Tab') {
      setRecording(false);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      setRecording(false);
      return;
    }
    const key = pressedSimulatedKey(event.nativeEvent);
    if (key === null) return;
    setRecording(false);
    onRecord(key);
  };
  return (
    <FieldRow
      untouched={false}
      label={<Text size="xs">Key</Text>}
      note={recording ? 'Press a key. Esc cancels, Tab moves on.' : null}
      control={
        <Button
          variant={recording ? 'light' : 'default'}
          size="compact-sm"
          fullWidth
          aria-label={mixed ? 'Simulated key, mixed' : 'Simulated key'}
          // Keeps the app's shortcuts off the keys pressed here (`isTextField`).
          data-records-keys={recording || undefined}
          onClick={(event) => {
            event.currentTarget.focus();
            setRecording(true);
          }}
          onKeyDown={onKeyDown}
          // Space would click the button when released.
          onKeyUp={(event) => {
            event.preventDefault();
          }}
          onBlur={() => {
            setRecording(false);
          }}
        >
          {recording
            ? 'Press a key…'
            : keyCombination(stored) || (mixed ? 'Mixed' : 'Record a key')}
        </Button>
      }
      extra={null}
      reset={null}
    >
      <Group gap={4} ml={CONTROL_OFFSET} mt={4}>
        <Chip.Group
          multiple
          value={held}
          onChange={(next) => {
            const holds = (name: string) => next.includes(name);
            onRecord({
              KeyCode: code,
              Win: holds('Win'),
              Ctrl: holds('Ctrl'),
              Alt: holds('Alt'),
              Shift: holds('Shift'),
            });
          }}
        >
          {HELD.map((name) => (
            // Without a key there is nothing to hold them with.
            <Chip key={name} value={name} size="xs" disabled={code === 0}>
              {name}
            </Chip>
          ))}
        </Chip.Group>
        {PICKED.map((picked) => (
          <Button
            key={picked.name}
            variant="default"
            size="compact-xs"
            onClick={() => {
              onRecord({ ...current, KeyCode: picked.code });
            }}
          >
            Use {picked.name}
          </Button>
        ))}
      </Group>
    </FieldRow>
  );
}
