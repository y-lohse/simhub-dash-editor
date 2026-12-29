import { Checkbox, Stack, Text, Title } from '@mantine/core';
import { memo, useId, type ReactNode } from 'react';
import { INVALID_VALUES, type Screen } from '../model/dashboard';
import {
  attachedLayer,
  screenKind,
  type LayerKind,
  type ScreenFormulaKey,
  type ScreenKind,
  type ScreenLimitKey,
} from '../model/screen-settings';
import { ChoiceField } from './ChoiceField';
import { ColourField } from './ColourField';
import { DraftField } from './DraftField';
import { FieldRow } from './FieldRow';
import { FormulaButton } from './FormulaButton';
import { FormulaCard } from './FormulaCard';
import { ImageField } from './ImageField';
import { evaluateMaths } from './maths';
import { KIND_NAMES, ROLE_NAMES } from './screen-marks';
import { screenLabel } from './ScreenList';
import { limited } from './setting-step';
import type { InspectedScreen, ScreenSettingsActions } from './use-screen-settings';
import { formulaMode } from './variable-mode';

const KINDS: readonly ScreenKind[] = ['normal', 'overlay', 'background', 'foreground'];

const FORMULAS: Record<ScreenFormulaKey, { name: string; empty: string }> = {
  ScreenEnabledExpression: { name: 'On/off formula', empty: 'No formula: always on.' },
  OverlayTriggerExpression: { name: 'Trigger formula', empty: 'Empty: always shown.' },
};

export function screenFormulaName(key: ScreenFormulaKey): string {
  return FORMULAS[key].name;
}

const nothing = () => undefined;

interface Props {
  inspected: InspectedScreen;
  /** Whether the file is the main one; a widget file has no layer screens drawn. */
  isMain: boolean;
  /** Whether it stands under the settings of the widget whose only screen it is. */
  underWidget: boolean;
  /** Whether roles and the on/off formula have an effect. */
  roles: boolean;
  /** Whether the widget item opened on the canvas ignores them. */
  ignoredHere: boolean;
  /** The canvas's screen when it is another one, else null. */
  onCanvas: string | null;
  actions: ScreenSettingsActions;
}

/**
 * A screen's settings: those that act on a screen of its kind. Memoised, as the live loop renders the
 * app at 60 Hz.
 */
export const ScreenSettingsPanel = memo(Panel);

function Panel({ inspected, isMain, underWidget, roles, ignoredHere, onCanvas, actions }: Props) {
  const { file, screen, screenIndex, status, formula } = inspected;
  const kind = screenKind(screen);
  const screens = file.dashboard.Screens ?? [];
  const overlay = screen.IsOverlayLayer === true;
  const normal = kind === 'normal';

  const formulaSetting = (key: ScreenFormulaKey) => {
    const { name, empty } = FORMULAS[key];
    const written = screen[key];
    const expression = written?.Expression ?? '';
    const open = formula === key;
    const button = (
      <FormulaButton
        name={name}
        has={expression !== ''}
        open={open}
        onClick={() => {
          actions.openFormula(key);
        }}
      />
    );
    const value = key === 'ScreenEnabledExpression' ? status?.enabled : status?.trigger;
    return (
      <Stack gap={2} key={key}>
        {expression.trim() === '' ? (
          <FieldRow
            untouched={false}
            label={<Text size="xs">{name}</Text>}
            control={<Text size="xs">{empty}</Text>}
            note={null}
            extra={button}
            reset={null}
          />
        ) : (
          <FormulaCard
            name={name}
            binding={{ property: key, mode: formulaMode(written), formula: expression }}
            result={value?.shown ?? null}
            problems={[]}
            open={open}
            action={button}
          />
        )}
      </Stack>
    );
  };

  const layerChoice = (layer: LayerKind) => {
    const label = `${KIND_NAMES[layer]} screen`;
    const flag = layer === 'background' ? 'IsBackgroundLayer' : 'IsForegroundLayer';
    const ofKind = (other: Screen) => screenKind(other) === layer;
    const options = screens.flatMap((other, index) =>
      ofKind(other) ? [{ value: index, label: screenLabel(other.Name, index) }] : [],
    );
    const attached = attachedLayer(screens, screen, layer);
    let value: number | string = -1;
    let note: string | null = null;
    if (attached.state === 'missing') {
      value = 'A screen that is not in the file';
      note = `No screen has ScreenId “${attached.id}”, so none is drawn.`;
    } else if (attached.state === 'found') {
      const other = screens[attached.screenIndex];
      if (other !== undefined && ofKind(other)) value = attached.screenIndex;
      else {
        value = screenLabel(other?.Name, attached.screenIndex);
        note =
          other?.[flag] === true
            ? `It has several kinds in the file.`
            : `Not a ${layer} screen. It is drawn all the same.`;
      }
    }
    if (note === null && options.length === 0) {
      note = `No ${layer} screen yet: set a screen's kind to ${KIND_NAMES[layer]}.`;
    }
    return (
      <Row key={layer} label={label} note={note}>
        {(id) => (
          <ChoiceField
            id={id}
            label={label}
            options={[{ value: -1, label: 'None' }, ...options]}
            value={value}
            missing="None"
            styles={{}}
            onChoose={(chosen) => {
              actions.setLayer(layer, chosen === -1 ? null : Number(chosen));
            }}
          />
        )}
      </Row>
    );
  };

  const limit = (label: string, key: ScreenLimitKey, integer: boolean) => (
    <Row label={label} note={null}>
      {(id) => (
        <DraftField
          id={id}
          label={label}
          text={String(screen[key] ?? 0)}
          refusal="Not a number or a sum"
          parse={(typed) => {
            const number = evaluateMaths(typed);
            if (number === undefined) return undefined;
            const within = Math.max(0, number);
            return integer ? Math.round(within) : within;
          }}
          onStart={actions.limits.start}
          onAccept={(value) => {
            actions.limits.write(key, Number(value));
          }}
          onCancel={actions.limits.restore}
          onStep={(steps, typed) => {
            const from = Number(typed ?? screen[key] ?? 0);
            actions.limits.write(
              key,
              limited({ control: 'number', min: 0, max: Infinity, integer }, from + steps),
            );
          }}
          input={{}}
        />
      )}
    </Row>
  );

  const users = (layer: LayerKind) =>
    screens.flatMap((other, index) => {
      const attached = attachedLayer(screens, other, layer);
      return attached.state === 'found' && attached.screenIndex === screenIndex
        ? [screenLabel(other.Name, index)]
        : [];
    });

  const notes: string[] = [];
  if (kind === 'mixed') {
    notes.push('The file makes this screen several kinds. It is left alone until you choose one.');
  }
  if (!isMain && !normal) {
    notes.push(
      'A widget draws no overlay, background or foreground screens. Roles never pick such a screen.',
    );
  } else {
    if (overlay) {
      notes.push('Drawn on top of the screens that allow overlays, while its trigger holds.');
    } else {
      for (const layer of ['background', 'foreground'] as const) {
        if (screen[layer === 'background' ? 'IsBackgroundLayer' : 'IsForegroundLayer'] !== true) {
          continue;
        }
        const names = users(layer);
        notes.push(
          names.length === 0
            ? `No screen uses it as its ${layer} screen yet: choose it in a normal screen's settings.`
            : `Used as ${layer} screen by ${names.join(', ')}.`,
        );
      }
    }
    if (!normal) notes.push('Its background colour and image are not drawn with other screens.');
  }

  const invalid = (screen[INVALID_VALUES] ?? []).map(
    ({ key, value }) => `The file has ${JSON.stringify(value)} as ${key}, which cannot be used.`,
  );

  return (
    <Stack gap={6} component="section" aria-label="Screen settings">
      <div>
        <Title order={underWidget ? 3 : 2} fz="md" style={{ overflowWrap: 'anywhere' }}>
          {screenLabel(screen.Name, screenIndex)}
        </Title>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {underWidget ? 'The only screen of' : 'Screen of'} {file.fileName}
        </Text>
      </div>
      {onCanvas !== null && (
        <Text size="xs" c="dimmed">
          The canvas shows “{onCanvas}”.
        </Text>
      )}
      {roles && (
        <Text size="xs" role="status" aria-label="Screen status">
          {statusText(inspected, isMain, overlay)}
        </Text>
      )}
      {roles && ignoredHere && (
        <Text size="xs" c="dimmed">
          The widget item opened here ignores roles and the on/off formula.
        </Text>
      )}
      <Row label="Name" note={null}>
        {(id) => (
          <DraftField
            id={id}
            label="Name"
            text={screen.Name ?? ''}
            refusal="A screen needs a name."
            parse={(typed) => (typed.trim() === '' ? undefined : typed)}
            onStart={nothing}
            onAccept={(value) => {
              actions.rename(String(value));
            }}
            // Written once, on leaving the field, so there is nothing to take back.
            onCancel={nothing}
            input={{ placeholder: screenLabel(undefined, screenIndex) }}
          />
        )}
      </Row>
      {(isMain || roles || !normal) && (
        <Row label="Kind" note={null}>
          {(id) => (
            <ChoiceField
              id={id}
              label="Kind"
              options={KINDS.map((each) => ({ value: each, label: KIND_NAMES[each] }))}
              value={kind === 'mixed' ? 'Several' : kind}
              missing=""
              styles={{}}
              onChoose={(chosen) => {
                const next = KINDS.find((each) => each === chosen);
                if (next !== undefined) actions.setKind(next);
              }}
            />
          )}
        </Row>
      )}
      {notes.map((note) => (
        <Text key={note} size="xs" c="dimmed">
          {note}
        </Text>
      ))}
      {invalid.map((note) => (
        <Text key={note} size="xs" c="yellow">
          {note}
        </Text>
      ))}
      {overlay && isMain && formulaSetting('OverlayTriggerExpression')}
      {normal && (
        <>
          <Row label="Background" note={null}>
            {(id) => (
              <ColourField
                id={id}
                label="Background"
                text={screen.BackgroundColor ?? ''}
                onStart={actions.colour.start}
                onAccept={actions.colour.write}
                onCancel={actions.colour.restore}
                input={{ placeholder: 'Not set' }}
              />
            )}
          </Row>
          <Row
            label="Image"
            note={
              isMain && screen.BackgroundLayerScreenId !== undefined
                ? "While the background screen is drawn, this screen's own background colour and image are not."
                : null
            }
          >
            {(id) => (
              <ImageField
                id={id}
                label="Image"
                fileName={file.fileName}
                text={screen.Background ?? ''}
                placeholder="No image"
                onChoose={actions.setImage}
              />
            )}
          </Row>
        </>
      )}
      {roles && normal && (
        <Checkbox.Group
          label="Shows when"
          size="xs"
          value={ROLE_NAMES.flatMap(({ role }) => (screen[role] === true ? [role] : []))}
          onChange={(chosen) => {
            for (const { role } of ROLE_NAMES) {
              const on = chosen.includes(role);
              if (on !== (screen[role] === true)) actions.setRole(role, on);
            }
          }}
        >
          <Stack gap={4} mt={4}>
            {ROLE_NAMES.map(({ role, label }) => (
              <Checkbox key={role} size="xs" value={role} label={label} />
            ))}
          </Stack>
        </Checkbox.Group>
      )}
      {roles && formulaSetting('ScreenEnabledExpression')}
      {!roles && (
        <Text size="xs" c="dimmed">
          Roles and the on/off formula work in a widget only when its item has “screen roles and
          activation” on. No item showing this file does.
        </Text>
      )}
      {isMain && normal && (
        <>
          {layerChoice('background')}
          {layerChoice('foreground')}
          <Checkbox
            size="xs"
            label="Overlays may cover it"
            checked={screen.AllowOverlays ?? true}
            onChange={(event) => {
              actions.setAllowOverlays(event.currentTarget.checked);
            }}
          />
        </>
      )}
      <Title order={underWidget ? 4 : 3} fz="xs" c="dimmed">
        Update rate
      </Title>
      {limit('Skipped frames', 'RenderingSkip', true)}
      {limit('Minimum time (ms)', 'MinimumRefreshIntervalMS', false)}
    </Stack>
  );
}

function statusText(inspected: InspectedScreen, isMain: boolean, overlay: boolean): string {
  const { screen, status } = inspected;
  const blank = (screen.ScreenEnabledExpression?.Expression ?? '').trim() === '';
  if (status === null || (!blank && status.enabled === null)) {
    return isMain ? 'Not computed yet.' : 'Computed while a screen of this file is on the canvas.';
  }
  const on = blank || status.enabled?.held === true;
  const text = `On now: ${on ? 'yes' : 'no'}.`;
  return overlay && isMain ? `${text} Showing now: ${on && status.showing ? 'yes' : 'no'}.` : text;
}

function Row({
  label,
  note,
  children,
}: {
  label: string;
  note: string | null;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <FieldRow
      untouched={false}
      label={
        <Text component="label" htmlFor={id} size="xs">
          {label}
        </Text>
      }
      control={children(id)}
      note={note}
      extra={null}
      reset={null}
    />
  );
}
