import { Badge, Code, Group, Stack, Text } from '@mantine/core';
import type { BindingProblem } from '../live/compute-screen';
import { itemName, itemType } from './item-summary';
import type { ShownInspection, ShownResult } from './item-inspection';
import type { ItemBinding } from './item-bindings';
import { itemProblems } from './problem-item';
import type { InspectedItem } from './use-item-inspection';

interface Props {
  selectedCount: number;
  /** The selected item when there is only one. */
  inspected: InspectedItem | null;
  shown: ShownInspection | null;
  /** The shown frame's problems. */
  problems: readonly BindingProblem[];
}

/** One selected item's bindings with their formulas and live results. */
export function InspectorTab({ selectedCount, inspected, shown, problems }: Props) {
  if (inspected === null) {
    return (
      <Text size="sm">
        {selectedCount > 1
          ? `${String(selectedCount)} items selected. Select a single one to see its formulas.`
          : 'Select an item on the canvas or in the item tree to see its formulas.'}
      </Text>
    );
  }
  const { item, bindings } = inspected;
  const name = itemName(item);
  const ownProblems = itemProblems(problems, item);
  const bound = new Set(bindings.map((binding) => binding.property));
  const otherProblems = ownProblems.filter((problem) => !bound.has(problem.property));
  return (
    <Stack gap="md" aria-label="Inspected item">
      <div>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {itemType(item)} {name === undefined ? '(unnamed)' : `"${name}"`}
        </Text>
        <Text size="sm" aria-label="Refresh limit">
          {shown === null ? 'Not computed yet.' : shown.refresh}
        </Text>
      </div>
      {bindings.length === 0 ? (
        <Text size="sm">This item has no bound properties.</Text>
      ) : (
        bindings.map((binding, index) => (
          <BindingCard
            key={binding.property}
            binding={binding}
            result={shown?.results[index] ?? null}
            problems={ownProblems
              .filter((problem) => problem.property === binding.property)
              .map((problem) => problem.reason)}
          />
        ))
      )}
      {otherProblems.length > 0 && (
        <section aria-label="Other problems">
          <Text size="sm" fw={600}>
            Other problems
          </Text>
          {otherProblems.map((problem) => (
            <Text key={`${problem.property}\n${problem.reason}`} size="xs" c="red">
              {problem.property}: {problem.reason}
            </Text>
          ))}
        </section>
      )}
    </Stack>
  );
}

function BindingCard({
  binding,
  result,
  problems,
}: {
  binding: ItemBinding;
  result: ShownResult | null;
  /** The frame's problems for the binding, shown when it never computed. */
  problems: readonly string[];
}) {
  return (
    <Stack gap={4} role="group" aria-label={binding.property}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
          {binding.property}
        </Text>
        <Badge size="sm" variant="light" color={binding.mode === 'formula' ? 'blue' : 'gray'}>
          {binding.mode}
        </Badge>
      </Group>
      <Code block aria-label="Formula" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {binding.formula ?? '(no formula)'}
      </Code>
      {result === null ? (
        <>
          <Text size="xs" c="dimmed">
            Not computed.
          </Text>
          {problems.map((problem) => (
            <Text key={problem} size="xs" c="red">
              {problem}
            </Text>
          ))}
        </>
      ) : (
        <>
          {result.result !== null && (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <Text size="xs">Result</Text>
              <Code aria-label="Result" style={{ overflowWrap: 'anywhere' }}>
                {result.result}
              </Code>
            </Group>
          )}
          {result.value !== null && (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <Text size="xs">{result.result === null ? 'Keeps' : 'Sets'}</Text>
              <Code aria-label="Value" style={{ overflowWrap: 'anywhere' }}>
                {result.value}
              </Code>
            </Group>
          )}
          {result.problems.map((problem) => (
            <Text key={problem} size="xs" c="red">
              {problem}
            </Text>
          ))}
        </>
      )}
    </Stack>
  );
}
