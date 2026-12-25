import { Accordion, ActionIcon, Stack, Text, Title } from '@mantine/core';
import { memo, useMemo, useState, type ReactNode } from 'react';
import type { BindingProblem } from '../live/compute-screen';
import { sameComputed } from '../live/reuse-computed';
import { setActions, type ButtonAction } from '../model/button-item';
import type { Item } from '../model/dashboard';
import { updateItem } from '../model/edit-dashboard';
import { settingDefault, settingState } from '../model/item-settings';
import { passedName, withoutPassedValue } from '../model/received-values';
import { typeName } from '../renderer/item-properties';
import { FormulaButton } from './FormulaButton';
import { FormulaCard } from './FormulaCard';
import { isBindable } from './formula-target';
import type { ShownInspection } from './item-inspection';
import { itemProblems } from './problem-item';
import { ReceivedValues } from './ReceivedValues';
import { SettingField } from './SettingField';
import { SECTIONS, SETTINGS, type Setting } from './setting-table';
import { UnsupportedField, UnsupportedNotice } from './UnsupportedField';
import type { InspectedItem } from './use-item-inspection';
import type { ShownReceivedValues } from './use-received-values';
import type { OnEdit } from './use-setting-edit';

const TYPE_NAMES: Record<Exclude<Item['kind'], 'Opaque'>, string> = {
  TextItem: 'Text',
  RectangleItem: 'Rectangle',
  EllipseItem: 'Ellipse',
  ImageItem: 'Image',
  Layer: 'Layer',
  GroupItem: 'Group',
  ButtonItem: 'Button',
  GradientItem: 'Gradient',
  LinearGaugeItem: 'Linear gauge',
  ArcGaugeItem: 'Arc gauge',
  WidgetItem: 'Widget',
};

interface Props {
  selectedCount: number;
  /** The selected item when there is only one. */
  inspected: InspectedItem | null;
  shown: ShownInspection | null;
  /** What a widget item gives its widget; null for another item. */
  received: ShownReceivedValues | null;
  /** The shown frame's problems. */
  problems: readonly BindingProblem[];
  /** In live mode a setting with a formula shows the formula; in static mode it can be edited. */
  live: boolean;
  onEdit: OnEdit;
  /** The property whose formula the editor has open. */
  openFormula: string | null;
  onOpenFormula: (property: string) => void;
}

/**
 * The selected item's settings. The live loop renders the app at 60 Hz with a new list of problems
 * each time, so the panel renders again only when what it shows changes.
 */
export const PropertyPanel = memo(
  Panel,
  (a, b) =>
    a.selectedCount === b.selectedCount &&
    a.inspected === b.inspected &&
    a.shown === b.shown &&
    a.received === b.received &&
    a.live === b.live &&
    a.onEdit === b.onEdit &&
    a.openFormula === b.openFormula &&
    a.onOpenFormula === b.onOpenFormula &&
    sameComputed(a.problems, b.problems),
);

function Panel({
  selectedCount,
  inspected,
  shown,
  received,
  problems,
  live,
  onEdit,
  openFormula,
  onOpenFormula,
}: Props) {
  // Held here, so that the sections stay as they are when the selection changes.
  const [open, setOpen] = useState<string[]>([]);
  // The action chosen for a button, which its keys do not say before a name is typed.
  const [picked, setPicked] = useState<{ item: string; choice: ButtonAction } | null>(null);
  const actions = inspected?.item.kind === 'ButtonItem' ? setActions(inspected.item.props) : [];
  const [first] = actions;
  // What is chosen stays chosen when its name is emptied, so what the file has is picked too.
  if (
    inspected !== null &&
    first !== undefined &&
    (picked?.item !== inspected.key || !actions.some((action) => action === picked.choice))
  ) {
    setPicked({ item: inspected.key, choice: first });
  }
  // Kept from one result to the next: a row renders again when its button is another element.
  const rowButtons = useMemo(
    () =>
      new Map(
        inspected === null
          ? []
          : SETTINGS.filter(({ key }) => isBindable(inspected.item.kind, key)).map((setting) => [
              setting.key,
              <FormulaButton
                key={setting.key}
                name={settingName(setting)}
                has={inspected.bindings.some(({ property }) => property === setting.key)}
                open={openFormula === setting.key}
                onClick={() => {
                  onOpenFormula(setting.key);
                }}
              />,
            ]),
      ),
    [inspected, openFormula, onOpenFormula],
  );
  if (inspected === null) {
    // With nothing selected the dashboard's settings stand here.
    return selectedCount > 1 ? (
      <Text size="sm">{`${String(selectedCount)} items selected.`}</Text>
    ) : null;
  }
  const { item, bindings, location } = inspected;
  const choice = picked?.item === inspected.key ? picked.choice : 'none';
  const actionRow = {
    choice,
    onPick: (next: ButtonAction) => {
      setPicked({ item: inspected.key, choice: next });
    },
  };
  // As drawn: what a formula gives a switch in live mode, else what the file has.
  const shows = ({ shownWith, shownWithAction }: Setting) => {
    if (shownWithAction !== undefined) {
      return choice === shownWithAction || actions.some((action) => action === shownWithAction);
    }
    if (shownWith === undefined) return true;
    const { key, values } = shownWith;
    const index = bindings.findIndex((binding) => binding.property === key);
    const computed = live && index >= 0 ? (shown?.results[index]?.on ?? null) : null;
    const written = settingState(item, key);
    const value: unknown =
      computed ?? (written.state === 'set' ? written.value : settingDefault(item.kind, key));
    return values.some((candidate) => candidate === value);
  };
  const settings = SETTINGS.filter(
    (setting) => setting.kinds.includes(item.kind) && shows(setting),
  );
  const ownProblems = itemProblems(problems, item);
  const offered = new Set<string>(settings.map((setting) => setting.key));
  const unlisted = ownProblems.filter(
    (problem) => !bindings.some((binding) => binding.property === problem.property),
  );
  const hasFormula = (setting: Setting) =>
    bindings.some((binding) => binding.property === setting.key);

  const card = (name: string, property: string) => {
    const index = bindings.findIndex((binding) => binding.property === property);
    const binding = bindings[index];
    return binding === undefined ? null : (
      <FormulaCard
        key={property}
        name={name}
        binding={binding}
        open={openFormula === property}
        action={
          <FormulaButton
            name={name}
            has
            open={openFormula === property}
            onClick={() => {
              onOpenFormula(property);
            }}
          />
        }
        result={shown?.results[index] ?? null}
        problems={ownProblems
          .filter((problem) => problem.property === property)
          .map((problem) => problem.reason)}
      />
    );
  };

  const field = (setting: Setting) => {
    const name = settingName(setting);
    const formula = hasFormula(setting);
    if (formula && live) return card(name, setting.key);
    const input = (
      <SettingField
        item={item}
        location={location}
        settings={[setting]}
        label={name}
        shortLabel={setting.label}
        onEdit={onEdit}
        extra={rowButtons.get(setting.key) ?? null}
        {...(setting.control === 'action' ? { action: actionRow } : {})}
      />
    );
    const { key } = setting;
    if (
      item.kind === 'Opaque' &&
      (key === 'Left' || key === 'Top' || key === 'Width' || key === 'Height' || key === 'Visible')
    ) {
      return (
        <UnsupportedField key={key} item={item} name={name} settingKey={key} live={live}>
          {input}
        </UnsupportedField>
      );
    }
    return (
      <Stack key={setting.key} gap={0}>
        {input}
        {formula && (
          <Text size="xs" c="dimmed" ml={116}>
            Has a formula, shown in live mode.
          </Text>
        )}
      </Stack>
    );
  };

  const fields = (section: readonly Setting[]) =>
    grouped(section).map((group) => {
      const [first] = group;
      if (first.set === null) return field(first);
      return (
        <SetFields
          key={first.set}
          name={first.set}
          // A part with a formula is read-only, so the parts cannot be changed together.
          together={!(live && group.some(hasFormula))}
          combined={(extra) => (
            <SettingField
              item={item}
              location={location}
              settings={group}
              label={first.set ?? ''}
              shortLabel={first.set ?? ''}
              onEdit={onEdit}
              extra={extra}
            />
          )}
        >
          {group.map(field)}
        </SetFields>
      );
    });

  const folded: ReactNode[] = [];
  const unfolded: ReactNode[] = [];
  const own: ReactNode[] = [];
  for (const { id, title, folded: foldable } of SECTIONS) {
    const section = settings.filter((setting) => setting.section === id);
    if (section.length === 0) continue;
    if (foldable) {
      const marked = section.some(
        (setting) => hasFormula(setting) || settingState(item, setting.key).state !== 'absent',
      );
      folded.push(
        <Accordion.Item key={id} value={id}>
          <Accordion.Control>
            <Text size="sm" fw={600} component="span">
              {title}
            </Text>
            {marked && (
              <Text component="span" size="xs" c="blue" ml={6} title="Changed or has a formula">
                <span role="img" aria-label="changed">
                  ●
                </span>
              </Text>
            )}
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap={6}>{fields(section)}</Stack>
          </Accordion.Panel>
        </Accordion.Item>,
      );
    } else {
      // The type's own section goes by the type's name.
      const heading = id === 'own' && item.kind !== 'Opaque' ? TYPE_NAMES[item.kind] : title;
      (id === 'own' ? own : unfolded).push(
        <Stack key={id} component="section" gap={6} aria-label={heading ?? undefined}>
          {heading !== null && (
            <Title order={3} fz="sm">
              {heading}
            </Title>
          )}
          {fields(section)}
          {id === 'own' && received !== null && (
            <ReceivedValues
              values={received}
              resultOf={(property) =>
                shown?.results[bindings.findIndex((one) => one.property === property)] ?? null
              }
              problemsOf={(property) =>
                ownProblems
                  .filter((problem) => problem.property === property)
                  .map((problem) => problem.reason)
              }
              openFormula={openFormula}
              onOpenFormula={onOpenFormula}
              onRemove={(index) => {
                const { fileName, screenIndex, path } = location;
                onEdit((current) =>
                  updateItem(current, fileName, screenIndex, path, (edited) =>
                    edited.kind === 'WidgetItem' ? withoutPassedValue(edited, index) : edited,
                  ),
                );
              }}
            />
          )}
        </Stack>,
      );
    }
  }

  const others = bindings.filter(
    ({ property }) => !offered.has(property) && passedName(property) === null,
  );
  return (
    // Keyed by the item, so that nothing typed for one is kept for another.
    <Stack key={inspected.key} gap="md" aria-label="Inspected item">
      <div>
        <Title order={2} fz="md" style={{ overflowWrap: 'anywhere' }}>
          {item.kind === 'Opaque' ? typeName(item) : TYPE_NAMES[item.kind]}
        </Title>
        {item.kind === 'Opaque' ? (
          <UnsupportedNotice item={item} />
        ) : (
          <Text size="xs" c="dimmed" aria-label="Refresh limit">
            {shown === null ? 'Not computed yet.' : shown.refresh}
          </Text>
        )}
      </div>
      {unfolded}
      {folded.length > 0 && (
        <Accordion
          multiple
          value={open}
          onChange={setOpen}
          mx="calc(var(--mantine-spacing-sm) * -1)"
          styles={{
            control: { paddingInline: 'var(--mantine-spacing-sm)' },
            label: { paddingBlock: 8 },
            content: { paddingInline: 'var(--mantine-spacing-sm)' },
          }}
        >
          {folded}
        </Accordion>
      )}
      {own}
      {others.length > 0 && (
        <Stack component="section" gap="sm" aria-label="Other formulas">
          <Title order={3} fz="sm">
            Other formulas
          </Title>
          {others.map((binding) => card(binding.property, binding.property))}
        </Stack>
      )}
      {unlisted.length > 0 && (
        <section aria-label="Other problems">
          <Text size="sm" fw={600}>
            Other problems
          </Text>
          {unlisted.map((problem) => (
            <Text key={`${problem.property}\n${problem.reason}`} size="xs" c="red">
              {problem.property}: {problem.reason}
            </Text>
          ))}
        </section>
      )}
    </Stack>
  );
}

/** The setting's name on its own, with its set's. */
function settingName({ set, label }: Setting): string {
  return set === null ? label : `${set} ${label.toLowerCase()}`;
}

/** The settings, those of one set together. */
function grouped(settings: readonly Setting[]): [Setting, ...Setting[]][] {
  const groups: [Setting, ...Setting[]][] = [];
  for (const setting of settings) {
    const last = groups.at(-1);
    if (setting.set !== null && last?.[0].set === setting.set) last.push(setting);
    else groups.push([setting]);
  }
  return groups;
}

/** A set's field for all its parts at once, above the parts that unfold on demand. */
function SetFields({
  name,
  together,
  combined,
  children,
}: {
  name: string;
  together: boolean;
  combined: (toggle: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const [apart, setApart] = useState(false);
  const label = `Edit ${name.toLowerCase()} one by one`;
  return (
    <Stack gap={6} role="group" aria-label={`${name}, each`}>
      {together ? (
        combined(
          <ActionIcon
            variant={apart ? 'light' : 'subtle'}
            color="gray"
            size="sm"
            aria-label={label}
            aria-pressed={apart}
            title={label}
            onClick={() => {
              setApart(!apart);
            }}
          >
            ⊞
          </ActionIcon>,
        )
      ) : (
        <Text size="xs">{name}</Text>
      )}
      {(apart || !together) && (
        <Stack gap={6} pl="sm">
          {children}
        </Stack>
      )}
    </Stack>
  );
}
