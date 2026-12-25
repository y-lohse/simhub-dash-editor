import { ActionIcon, Switch, Text } from '@mantine/core';
import { memo, useContext, useId, type ReactNode } from 'react';
import type { ItemLocation } from '../live/item-inspection';
import type { Item } from '../model/dashboard';
import { withBrush } from '../model/gradient';
import { settingDefault, settingState, type SettingValue } from '../model/item-settings';
import type { ButtonAction } from '../model/button-item';
import { widgetFileNamed } from '../model/widget-files';
import { ChoiceField } from './ChoiceField';
import { ColourField } from './ColourField';
import { ActionField } from './ActionField';
import { DraftField } from './DraftField';
import { DragLabel } from './DragLabel';
import { FieldRow } from './FieldRow';
import { FontField } from './FontField';
import { GradientField } from './GradientField';
import { ImageField } from './ImageField';
import { MultilineField } from './MultilineField';
import { ScreenField } from './ScreenField';
import { WidgetFileField } from './WidgetFileField';
import { WidgetFilesContext } from './widget-context';
import { evaluateMaths } from './maths';
import type { Setting } from './setting-table';
import { useSettingEdit, type OnEdit, type SettingEdit } from './use-setting-edit';
import type { Edit } from './open-document';
import { WeightField } from './WeightField';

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
    case 'screen':
      return typeof value === 'number';
    case 'switch':
      return typeof value === 'boolean';
    case 'choice':
    case 'weight':
      // A value the list does not know is still shown.
      return typeof value === typeof setting.options[0]?.value;
    case 'text':
    case 'lines':
    case 'font':
    case 'widgetFile':
    case 'colour':
    case 'image':
      return typeof value === 'string';
    // Its value is an object, which its own field reads.
    case 'action':
    case 'gradient':
      return false;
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
  /** The action chosen, for the row that chooses a button's. */
  action?: { readonly choice: ButtonAction; readonly onPick: (choice: ButtonAction) => void };
}

/**
 * One row of the panel. The panel renders again with every new result of a formula, up to 60 times a
 * second, so a row renders again only when what it is given changes.
 */
export const SettingField = memo(
  Field,
  (a, b) =>
    a.item === b.item &&
    a.location === b.location &&
    a.settings.length === b.settings.length &&
    a.settings.every((setting, i) => setting === b.settings[i]) &&
    a.label === b.label &&
    a.shortLabel === b.shortLabel &&
    a.onEdit === b.onEdit &&
    a.extra === b.extra &&
    a.action?.choice === b.action?.choice,
);

function Field({ item, location, settings, label, shortLabel, onEdit, extra, action }: Props) {
  const id = useId();
  const [setting] = settings;
  const edit = useSettingEdit(
    location,
    settings.map(({ key }) => key),
    settings.some(({ sizesImage }) => sizesImage === true),
    onEdit,
  );
  if (setting.control === 'action') {
    return item.kind === 'ButtonItem' && action !== undefined ? (
      <ActionField item={item} id={id} edit={edit} {...action} />
    ) : null;
  }
  if (setting.control === 'gradient') {
    return (
      <FieldRow
        untouched={item.kind !== 'GradientItem' || item.props.Color === undefined}
        label={<Text size="xs">{shortLabel}</Text>}
        note={null}
        control={null}
        extra={extra}
        reset={null}
      >
        <GradientField
          brush={item.kind === 'GradientItem' ? item.props.Color : undefined}
          onStart={edit.start}
          onChange={(update) => {
            edit.change((current) => withBrush(current, update));
          }}
          onCancel={edit.restore}
        />
      </FieldRow>
    );
  }
  const shown = fieldValue(item, settings);
  const once = (value: SettingValue, prepare?: Edit) => {
    edit.start();
    edit.write(value, prepare);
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
          item={item}
          holder={location.fileName}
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
        shown.resettable && setting.control !== 'image' ? (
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

function Control({
  item,
  holder,
  id,
  label,
  setting,
  shown,
  edit,
  onChoose,
}: {
  item: Item;
  /** The file the item is in. */
  holder: string;
  id: string;
  label: string;
  setting: Setting;
  shown: FieldValue;
  edit: SettingEdit;
  /** A change that is a step of its own. */
  onChoose: (value: SettingValue, prepare?: Edit) => void;
}) {
  const { value, untouched } = shown;
  const widgets = useContext(WidgetFilesContext);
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
    case 'text': {
      // What SimHub writes for none shows as an empty field, and an emptied field writes it.
      const { blank } = setting;
      return (
        <DraftField
          {...field}
          text={field.text === blank ? '' : field.text}
          refusal=""
          parse={(typed) => (typed === '' && blank !== undefined ? blank : typed)}
          input={{ placeholder: missing, styles: { input: greyed } }}
        />
      );
    }
    case 'colour':
      return <ColourField {...field} input={{ placeholder: missing, styles: { input: greyed } }} />;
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
    case 'lines':
      return (
        <MultilineField {...field} input={{ placeholder: missing, styles: { input: greyed } }} />
      );
    case 'font':
      return <FontField {...field} input={{ placeholder: missing, styles: { input: greyed } }} />;
    case 'image':
      return (
        <ImageField
          id={id}
          label={label}
          fileName={holder}
          text={field.text}
          placeholder={missing}
          onChoose={(name, prepare) => {
            if (name === null) edit.reset();
            else onChoose(name, prepare);
          }}
        />
      );
    case 'action':
    case 'gradient':
      return null;
    case 'widgetFile':
      return (
        <WidgetFileField
          id={id}
          label={label}
          value={value}
          missing={missing}
          styles={{ input: greyed }}
          holder={holder}
          edit={edit}
        />
      );
    case 'screen': {
      const file = item.kind === 'WidgetItem' ? item.props.FileName : undefined;
      return (
        <ScreenField
          id={id}
          label={label}
          value={value}
          missing={missing}
          styles={{ input: greyed }}
          onChoose={onChoose}
          screens={widgetFileNamed(widgets, file)?.dashboard.Screens ?? null}
        />
      );
    }
    case 'choice':
    case 'weight': {
      const choice = {
        id,
        label,
        options: setting.options,
        value,
        missing,
        styles: { input: greyed },
        onChoose,
      };
      return setting.control === 'choice' ? (
        <ChoiceField {...choice} />
      ) : (
        <WeightField {...choice} item={item} />
      );
    }
  }
}
