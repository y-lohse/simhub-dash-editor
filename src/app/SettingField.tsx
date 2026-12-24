import { ActionIcon, Box, Group, NativeSelect, Switch, Text } from '@mantine/core';
import { useId, type ReactNode } from 'react';
import type { ItemLocation } from '../live/item-inspection';
import { formatColor, parseColor } from '../model/color';
import type { Item } from '../model/dashboard';
import { settingDefault, settingState, type SettingValue } from '../model/item-settings';
import { ColourPickerButton } from './ColourPickerButton';
import { DraftField } from './DraftField';
import { DragLabel } from './DragLabel';
import { evaluateMaths } from './maths';
import type { Setting } from './setting-table';
import { useSettingEdit, type OnEdit, type SettingEdit } from './use-setting-edit';

/** What a field shows: of one setting, or of all those of a set together. */
export interface FieldValue {
  /** The value in the file, else SimHub's default; null when neither, or when they differ. */
  readonly value: SettingValue | null;
  readonly mixed: boolean;
  /** No key is in the file. */
  readonly untouched: boolean;
  /** The file's wrongly typed value, as text; null without one. */
  readonly unreadable: string | null;
  readonly resettable: boolean;
}

export function fieldValue(item: Item, settings: readonly Setting[]): FieldValue {
  const parts = settings.map((setting) => {
    const state = settingState(item, setting.key);
    const fallback = settingDefault(item.kind, setting.key);
    const found = state.state === 'set' ? state.value : undefined;
    const readable = isValueOf(setting, found) ? found : undefined;
    const unreadable =
      state.state === 'invalid' || (state.state === 'set' && readable === undefined)
        ? JSON.stringify(state.value)
        : null;
    return {
      value: readable ?? (state.state === 'absent' ? fallback : undefined) ?? null,
      untouched: state.state === 'absent',
      unreadable,
      resettable: state.state !== 'absent' && fallback !== undefined,
    };
  });
  const [first] = parts;
  const mixed = parts.some((part) => part.value !== first?.value);
  return {
    value: mixed ? null : (first?.value ?? null),
    mixed,
    untouched: parts.every((part) => part.untouched),
    unreadable: parts.find((part) => part.unreadable !== null)?.unreadable ?? null,
    resettable: parts.some((part) => part.resettable),
  };
}

function isValueOf(setting: Setting, value: unknown): value is SettingValue {
  switch (setting.control) {
    case 'number':
      return typeof value === 'number';
    case 'switch':
      return typeof value === 'boolean';
    case 'choice':
      return setting.options.some((option) => option.value === value);
    case 'text':
    case 'colour':
      return typeof value === 'string';
  }
}

interface Props {
  item: Item;
  location: ItemLocation;
  /** One setting, or those of a set changed together: they share their control. */
  settings: readonly [Setting, ...Setting[]];
  /** Its name for assistive technology, and on screen when `shortLabel` is the same. */
  label: string;
  shortLabel: string;
  onEdit: OnEdit;
  /** Shown before the reset button. */
  extra: ReactNode;
}

export function SettingField({
  item,
  location,
  settings,
  label,
  shortLabel,
  onEdit,
  extra,
}: Props) {
  const id = useId();
  const [setting] = settings;
  const edit = useSettingEdit(
    location,
    settings.map(({ key }) => key),
    onEdit,
  );
  const shown = fieldValue(item, settings);
  const once = (value: SettingValue) => {
    edit.start();
    edit.write(value);
  };

  return (
    <FieldRow
      untouched={shown.untouched}
      label={
        setting.control === 'number' ? (
          <DragLabel
            htmlFor={id}
            value={typeof shown.value === 'number' ? shown.value : null}
            limits={setting}
            onStart={edit.start}
            onDrag={edit.write}
            onReturn={edit.restore}
          >
            {shortLabel}
          </DragLabel>
        ) : (
          <Text component="label" htmlFor={id} size="xs">
            {shortLabel}
          </Text>
        )
      }
      note={
        shown.unreadable === null ? null : `The file has ${shown.unreadable}, which cannot be used.`
      }
      control={
        <Control
          id={id}
          label={label}
          setting={setting}
          shown={shown}
          edit={edit}
          onChoose={once}
        />
      }
      extra={extra}
      reset={
        shown.resettable ? (
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={`Reset ${label.toLowerCase()}`}
            title="Reset"
            onClick={edit.reset}
          >
            ↺
          </ActionIcon>
        ) : null
      }
    />
  );
}

/** One line of the panel: name, control, then the two small buttons' places. */
export function FieldRow({
  label,
  control,
  note,
  extra,
  reset,
  untouched,
}: {
  label: ReactNode;
  control: ReactNode;
  note: string | null;
  extra: ReactNode;
  reset: ReactNode;
  untouched: boolean;
}) {
  return (
    <Box data-untouched={untouched || undefined}>
      <Group gap={4} wrap="nowrap" mih={30}>
        <Box w={112} style={{ flexShrink: 0 }}>
          {label}
        </Box>
        <Box style={{ flex: 1, minWidth: 0 }}>{control}</Box>
        <Box w={22} style={{ flexShrink: 0 }}>
          {extra}
        </Box>
        <Box w={22} style={{ flexShrink: 0 }}>
          {reset}
        </Box>
      </Group>
      {note !== null && (
        <Text size="xs" c="dimmed" ml={116}>
          {note}
        </Text>
      )}
    </Box>
  );
}

function Control({
  id,
  label,
  setting,
  shown,
  edit,
  onChoose,
}: {
  id: string;
  label: string;
  setting: Setting;
  shown: FieldValue;
  edit: SettingEdit;
  /** A change that is a step of its own. */
  onChoose: (value: SettingValue) => void;
}) {
  const { value, untouched } = shown;
  const missing = shown.mixed ? 'Mixed' : 'Not set';
  const greyed = untouched ? { color: 'var(--mantine-color-dimmed)' } : {};
  const field = {
    id,
    label,
    text: value === null ? '' : String(value),
    onStart: edit.start,
    onAccept: edit.write,
    onCancel: edit.restore,
  };
  switch (setting.control) {
    case 'number':
      return (
        <DraftField
          {...field}
          refusal="Not a number or a sum"
          parse={(typed) => {
            const number = evaluateMaths(typed);
            if (number === undefined) return undefined;
            const limited = Math.min(setting.max, Math.max(setting.min, number));
            return setting.integer ? Math.round(limited) : limited;
          }}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'text':
      return (
        <DraftField
          {...field}
          refusal=""
          parse={(typed) => typed}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    case 'colour':
      return (
        <DraftField
          {...field}
          refusal="Use #AARRGGBB, transparency first"
          parse={(typed) => {
            const color = parseColor(typed.trim());
            return color === null ? undefined : formatColor(color);
          }}
          input={{
            placeholder: missing,
            styles: { input: greyed },
            leftSectionPointerEvents: 'all',
            leftSection: (
              <ColourPickerButton
                label={label}
                color={field.text}
                onStart={edit.start}
                onPick={edit.write}
                onCancel={edit.restore}
              />
            ),
          }}
        />
      );
    case 'switch':
      return (
        <Switch
          id={id}
          size="xs"
          aria-label={label}
          label={value === null ? missing : value === true ? 'Yes' : 'No'}
          styles={{ label: greyed }}
          opacity={untouched ? 0.6 : 1}
          checked={value === true}
          onChange={(event) => {
            onChoose(event.currentTarget.checked);
          }}
        />
      );
    case 'choice':
      return (
        <NativeSelect
          id={id}
          size="xs"
          aria-label={label}
          styles={{ input: greyed }}
          value={setting.options.findIndex((option) => option.value === value)}
          data={[
            ...(value === null ? [{ value: '-1', label: missing, disabled: true }] : []),
            ...setting.options.map((option, index) => ({
              value: String(index),
              label: option.label,
            })),
          ]}
          onChange={(event) => {
            const option = setting.options[Number(event.currentTarget.value)];
            if (option !== undefined) onChoose(option.value);
          }}
        />
      );
  }
}
