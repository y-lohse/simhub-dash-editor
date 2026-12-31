import { Accordion, ActionIcon, Group, Stack, Text, Title } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { SECTIONS, type Setting } from './setting-table';

interface Props {
  settings: readonly Setting[];
  /** The heading of the section with the settings of the items' own type. */
  ownTitle: string | null;
  /** Whether a folded section is marked for the setting. */
  marked: (setting: Setting) => boolean;
  /** Whether the settings of a set can be changed together. */
  together: (set: readonly Setting[]) => boolean;
  field: (setting: Setting) => ReactNode;
  /** The field for a whole set, with the button that unfolds its parts. */
  setField: (set: readonly [Setting, ...Setting[]], toggle: ReactNode) => ReactNode;
  /** Under the settings of the own type. */
  afterOwn: ReactNode;
  /** The ids of the unfolded sections. */
  open: string[];
  onOpenChange: (open: string[]) => void;
}

/** The rows of `settings` under their headings, some of them folded. */
export function SettingSections({
  settings,
  ownTitle,
  marked,
  together,
  field,
  setField,
  afterOwn,
  open,
  onOpenChange,
}: Props) {
  const fields = (section: readonly Setting[]) =>
    grouped(section).map((group) => {
      const [first] = group;
      if (first.set === null) return field(first);
      return (
        <SetFields
          key={first.set}
          name={first.set}
          together={together(group)}
          combined={(toggle) => setField(group, toggle)}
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
      folded.push(
        <Accordion.Item key={id} value={id}>
          <Accordion.Control>
            <Text size="sm" fw={600} component="span">
              {title}
            </Text>
            {section.some(marked) && (
              <Text
                component="span"
                size="xs"
                c="blue"
                ml={6}
                title="Has changed settings or formulas"
              >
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
      const heading = id === 'own' ? ownTitle : title;
      (id === 'own' || id === 'typography' ? own : unfolded).push(
        <Stack key={id} component="section" gap={6} aria-label={heading ?? undefined}>
          {heading !== null && (
            <Title order={3} fz="sm">
              {heading}
            </Title>
          )}
          {id === 'typography' ? (
            <Typography settings={section} field={field} together={together} />
          ) : (
            fields(section)
          )}
          {id === 'own' && afterOwn}
        </Stack>,
      );
    }
  }
  return (
    <>
      {unfolded}
      {folded.length > 0 && (
        <Accordion
          multiple
          value={open}
          onChange={onOpenChange}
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
    </>
  );
}

/** The setting's name on its own, with its set's. */
export function settingName({ set, label }: Setting): string {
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

function Typography({ settings, field, together }: Pick<Props, 'settings' | 'field' | 'together'>) {
  const row = (...keys: Setting['key'][]) => {
    const entries = keys.flatMap((key) => settings.filter((setting) => setting.key === key));
    if (!together(entries)) return entries.map(field);
    return (
      <Group grow wrap="nowrap" gap={6} align="flex-start">
        {entries.map(field)}
      </Group>
    );
  };
  return (
    <>
      {settings.filter(({ key }) => key === 'Font').map(field)}
      {row('FontWeight', 'FontSize')}
      {row('HorizontalAlignment', 'VerticalAlignment', 'FontStyle')}
    </>
  );
}
