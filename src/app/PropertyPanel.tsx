import { Stack, Text, Title } from '@mantine/core';
import { memo, useCallback, useMemo, useState } from 'react';
import type { BindingProblem } from '../live/compute-screen';
import { sameComputed } from '../live/reuse-computed';
import { setActions } from '../model/button-item';
import { updateItem } from '../model/edit-dashboard';
import { settingDefault, settingState } from '../model/item-settings';
import { passedName, withoutPassedValue } from '../model/received-values';
import { settingChange } from './field-value';
import { CONTROL_OFFSET } from './FieldRow';
import { FormulaButton } from './FormulaButton';
import { rowValue } from './formula-row';
import { FormulaRow } from './FormulaRow';
import { isBindable, isColourSetting } from './formula-target';
import type { ShownInspection } from './item-inspection';
import { itemProblems } from './problem-item';
import { ReceivedValues } from './ReceivedValues';
import type { EditedItem } from './setting-step';
import { SettingField } from './SettingField';
import { settingName, SettingSections } from './SettingSections';
import { SETTINGS, type Setting } from './setting-table';
import { SeveralPanel } from './SeveralPanel';
import { typeLabel } from './type-label';
import { UnsupportedField, UnsupportedNotice } from './UnsupportedField';
import { useActionPick } from './use-action-pick';
import type { SeveralItems } from './use-inspected-items';
import type { InspectedItem } from './use-item-inspection';
import type { ShownReceivedValues } from './use-received-values';
import type { OnEdit } from './use-setting-edit';

interface Props {
  /** The selected items when there are several. */
  several: SeveralItems | null;
  /** The selected item when there is only one. */
  inspected: InspectedItem | null;
  shown: ShownInspection | null;
  /** What a widget item gives its widget; null for another item. */
  received: ShownReceivedValues | null;
  /** The shown frame's problems. */
  problems: readonly BindingProblem[];
  /** In live mode a setting with a formula shows what it gets; in static mode it can be edited. */
  live: boolean;
  onEdit: OnEdit;
  /** The property whose formula the editor has open. */
  openFormula: string | null;
  onToggleFormula: (property: string) => void;
}

/**
 * The selected items' settings. The live loop renders the app at 60 Hz with a new list of problems
 * each time, so the panel renders again only when what it shows changes.
 */
export const PropertyPanel = memo(
  Panel,
  (a, b) =>
    a.several === b.several &&
    a.inspected === b.inspected &&
    a.shown === b.shown &&
    a.received === b.received &&
    a.live === b.live &&
    a.onEdit === b.onEdit &&
    a.openFormula === b.openFormula &&
    a.onToggleFormula === b.onToggleFormula &&
    sameComputed(a.problems, b.problems),
);

function Panel({
  several,
  inspected,
  shown,
  received,
  problems,
  live,
  onEdit,
  openFormula,
  onToggleFormula,
}: Props) {
  // Held here, so that the sections stay as they are when the selection changes.
  const [open, setOpen] = useState<string[]>([]);
  const actionPick = useActionPick(
    inspected?.key ?? null,
    inspected === null ? [] : [inspected.item],
  );
  // Kept from one result to the next, as a row renders again when it is given other objects.
  const targets = useMemo(
    (): readonly [EditedItem] | null => (inspected === null ? null : [inspected]),
    [inspected],
  );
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
                  onToggleFormula(setting.key);
                }}
              />,
            ]),
      ),
    [inspected, openFormula, onToggleFormula],
  );
  const removePassed = useCallback(
    (index: number) => {
      if (inspected === null) return;
      const { fileName, screenIndex, path } = inspected.location;
      onEdit((current) =>
        updateItem(current, fileName, screenIndex, path, (edited) =>
          edited.kind === 'WidgetItem' ? withoutPassedValue(edited, index) : edited,
        ),
      );
    },
    [inspected, onEdit],
  );
  if (inspected === null || targets === null) {
    // With nothing selected the shown screen's settings stand here.
    return several === null ? null : (
      <SeveralPanel
        inspected={several}
        live={live}
        onEdit={onEdit}
        open={open}
        onOpenChange={setOpen}
      />
    );
  }
  const { item, bindings } = inspected;
  const actions = item.kind === 'ButtonItem' ? setActions(item.props) : [];
  // As drawn: what a formula gives a switch in live mode, else what the file has.
  const shows = ({ shownWith, shownWithAction }: Setting) => {
    if (shownWithAction !== undefined) {
      return (
        actionPick.choice === shownWithAction ||
        actions.some((action) => action === shownWithAction)
      );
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

  const resultOf = (property: string) =>
    shown?.results[bindings.findIndex((binding) => binding.property === property)] ?? null;
  const problemsOf = (property: string) =>
    ownProblems.filter((problem) => problem.property === property).map((problem) => problem.reason);
  // A formula that never gave anything leaves the setting its written value.
  const writtenValue = (property: string) => {
    const setting = SETTINGS.find((one) => one.key === property);
    const written = setting === undefined ? undefined : settingState(item, setting.key);
    const value = written?.state === 'set' ? written.value : undefined;
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? value
      : undefined;
  };
  const formulaRow = (name: string, property: string, bare: boolean) => (
    <FormulaRow
      key={property}
      name={name}
      property={property}
      button={name}
      verbatim={false}
      open={openFormula === property}
      onToggle={onToggleFormula}
      bare={bare}
      passed={null}
      onRemove={null}
      unused={undefined}
      dimmed={false}
      {...rowValue(
        resultOf(property),
        problemsOf(property),
        isColourSetting(item.kind, property),
        writtenValue(property),
      )}
    />
  );

  const field = (setting: Setting) => {
    const name = settingName(setting);
    const formula = hasFormula(setting);
    if (formula && live) return formulaRow(name, setting.key, setting.section === 'typography');
    const input = (
      <SettingField
        targets={targets}
        settings={[setting]}
        label={name}
        shortLabel={setting.label}
        onEdit={onEdit}
        extra={rowButtons.get(setting.key) ?? null}
        {...(setting.control === 'action' ? { action: actionPick } : {})}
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
          <Text size="xs" c="dimmed" ml={setting.section === 'typography' ? 0 : CONTROL_OFFSET}>
            Has a formula, shown in live mode.
          </Text>
        )}
      </Stack>
    );
  };

  const others = bindings.filter(
    ({ property }) => !offered.has(property) && passedName(property) === null,
  );
  return (
    // Keyed by the item, so that nothing typed for one is kept for another.
    <Stack key={inspected.key} gap="md" aria-label="Inspected item">
      <div>
        <Title order={2} fz="md" style={{ overflowWrap: 'anywhere' }}>
          {typeLabel(item)}
        </Title>
        {item.kind === 'Opaque' && <UnsupportedNotice item={item} />}
        {item.kind === 'ButtonItem' && live && (
          <Text size="xs" c="dimmed">
            Hold B and click to try the button.
          </Text>
        )}
      </div>
      <SettingSections
        settings={settings}
        ownTitle={item.kind === 'Opaque' ? null : typeLabel(item)}
        marked={(setting) => settingChange(item, setting, hasFormula(setting)).marked}
        // A part with a formula is read-only, so the parts cannot be changed together.
        together={(set) => !(live && set.some(hasFormula))}
        field={field}
        setField={(set, toggle) => (
          <SettingField
            targets={targets}
            settings={set}
            label={set[0].set ?? ''}
            shortLabel={set[0].set ?? ''}
            onEdit={onEdit}
            extra={toggle}
          />
        )}
        afterOwn={
          received !== null && (
            <ReceivedValues
              values={received}
              resultOf={resultOf}
              problemsOf={problemsOf}
              openFormula={openFormula}
              onToggleFormula={onToggleFormula}
              onRemove={removePassed}
            />
          )
        }
        open={open}
        onOpenChange={setOpen}
      />
      {others.length > 0 && (
        <Stack component="section" gap="sm" aria-label="Other formulas">
          <Title order={3} fz="sm">
            Other formulas
          </Title>
          {others.map((binding) => formulaRow(binding.property, binding.property, false))}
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
