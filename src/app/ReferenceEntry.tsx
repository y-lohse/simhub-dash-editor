import { Button, Code, Group, Stack, Text, Title } from '@mantine/core';
import type {
  ReferenceEntry as FunctionEntry,
  ReferenceArgument,
} from '../formula/function-reference';
import type { StandardInput } from '../formula/standard-inputs';
import { insertionOf, itemSummary, type Insertion, type ReferenceItem } from './reference-items';
import { formatDateTime, formatDuration } from './temporal-text';
import { currentValue, type SetValues, type TestValue } from './test-values';

/** A text of the reference, with what it marks as code shown as code. */
export function ReferenceText({ text }: { text: string }) {
  return text.split('`').map((part, i) => (i % 2 === 0 ? part : <Code key={i}>{part}</Code>));
}

interface Props {
  item: ReferenceItem;
  values: SetValues;
  /** Null when the formula cannot be changed. */
  onInsert: ((insertion: Insertion) => void) | null;
  onBack: () => void;
}

/** Everything the reference holds about one item. */
export function ReferenceEntry({ item, values, onInsert, onBack }: Props) {
  const insertion = insertionOf(item);
  return (
    <Stack component="article" gap={6} px="sm" pb="sm" aria-label={item.name}>
      <Group
        justify="space-between"
        wrap="nowrap"
        pos="sticky"
        top={0}
        bg="var(--mantine-color-body)"
      >
        {onInsert !== null && insertion !== null && (
          <Button
            size="compact-xs"
            onClick={() => {
              onInsert(insertion);
            }}
          >
            Insert
          </Button>
        )}
        <Button size="compact-xs" variant="subtle" color="gray" ml="auto" onClick={onBack}>
          ‹ Back
        </Button>
      </Group>
      <Details item={item} values={values} />
    </Stack>
  );
}

function Details({ item, values }: { item: ReferenceItem; values: SetValues }) {
  return (
    <>
      <Title order={3} fz="xs" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
        {heading(item)}
      </Title>
      {item.kind === 'entry' && (
        <Text size="xs" c="dimmed">
          {item.entry.group}
        </Text>
      )}
      <Text size="xs">
        <ReferenceText text={itemSummary(item)} />
      </Text>
      {item.kind === 'entry' && <EntryDetails entry={item.entry} />}
      {item.kind === 'input' && <InputDetails input={item.input} values={values} />}
      {item.kind === 'variable' && item.expression !== '' && (
        <>
          <Text size="xs" c="dimmed">
            Its formula
          </Text>
          <Code block>{item.expression}</Code>
        </>
      )}
    </>
  );
}

/** The entry without what acts on it, as the tip over a name shows it. */
export function ReferenceDetails({ item, values }: { item: ReferenceItem; values: SetValues }) {
  return (
    <Stack component="article" gap={6} px="sm" pb="sm" aria-label={item.name}>
      <Details item={item} values={values} />
    </Stack>
  );
}

function heading(item: ReferenceItem): string {
  if (item.kind === 'variable') return `[variable.${item.name}]`;
  if (item.kind === 'input') return `[${item.name}]`;
  const { entry } = item;
  if (entry.form !== 'call') return entry.written;
  const args = entry.arguments.map(({ name, optional, repeats }) => {
    const written = repeats ? `${name}, …` : name;
    return optional ? `[${written}]` : written;
  });
  return `${entry.name}(${args.join(', ')})`;
}

function argumentNote({ kind, optional, repeats }: ReferenceArgument): string {
  return [kind, optional ? 'optional' : '', repeats ? 'can be repeated' : '']
    .filter(Boolean)
    .join(', ');
}

function EntryDetails({ entry }: { entry: FunctionEntry }) {
  switch (entry.form) {
    case 'call':
      return (
        entry.arguments.length > 0 && (
          <Stack component="dl" gap={4} m={0} aria-label="Arguments">
            {entry.arguments.map((argument) => (
              <div key={argument.name}>
                <Text component="dt" size="xs">
                  <Code>{argument.name}</Code> ({argumentNote(argument)})
                </Text>
                <Text component="dd" size="xs" c="dimmed" ml="sm">
                  <ReferenceText text={argument.meaning} />
                </Text>
              </div>
            ))}
          </Stack>
        )
      );
    case 'operator':
      return (
        <Text size="xs">
          Written{' '}
          {entry.spellings.map((spelling) => (
            <Code key={spelling} mr={4}>
              {spelling}
            </Code>
          ))}
        </Text>
      );
    case 'format code':
      return (
        <Text size="xs">
          {entry.codes.map((code) => (
            <Code key={code} mr={4}>
              {code}
            </Code>
          ))}
          for {entry.formats.map((format) => `${format}s`).join(' and ')},{' '}
          {entry.alone ? 'on its own' : 'in a pattern'}
        </Text>
      );
    case 'value':
      return null;
  }
}

function valueText(value: TestValue): string {
  switch (value.type) {
    case 'number':
      return String(value.value);
    case 'boolean':
      return value.value ? 'True' : 'False';
    case 'text':
      return JSON.stringify(value.value);
    case 'duration':
      return formatDuration(value.ticks);
    case 'date':
      return value.now ? 'Now' : formatDateTime(value.ticks);
  }
}

function InputDetails({ input, values }: { input: StandardInput; values: SetValues }) {
  const value = currentValue({ name: input.fullName, type: input.type, uses: [] }, values);
  return (
    <>
      <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
        {input.fullName}
      </Text>
      <Text size="xs">Type: {input.type}</Text>
      <Text size="xs">
        Test value: <Code aria-label="Test value">{valueText(value)}</Code>
      </Text>
    </>
  );
}
