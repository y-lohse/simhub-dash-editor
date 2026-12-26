import { Badge, Box, Button, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import { lazy, memo, Suspense, useCallback, useId, useMemo, useRef, useState } from 'react';
import type { DashboardVariable } from '../model/dashboard';
import type { InputUse } from '../model/input-finder';
import type { CodeEditorHandle } from './CodeEditor';
import { CHOICE_HEIGHT, ColourScale, SCALE_HEIGHT, type ScaleField } from './ColourScale';
import { FormatCodeField, type FormatField } from './FormatCodeField';
import { formulaInputs } from './formula-inputs';
import { FormulaResult } from './FormulaResult';
import type { Gesture } from './history';
import { InputRow } from './InputRow';
import { MarkList, type ListedMark } from './MarkList';
import { textareaText } from './line-endings';
import type { ShownResult } from './item-inspection';
import type { FormulaName } from './formula-tokens';
import { findReferenceItem, referenceItems, type Insertion } from './reference-items';
import { ReferencePanel } from './ReferencePanel';
import { currentValue, resetTestValue, setTestValue, type SetValues } from './test-values';
import { useKeyDown } from './use-key-down';
import { useReferenceView } from './use-reference-view';

// Loaded when a formula is first opened: it is a large piece of code.
const CodeEditor = lazy(async () => ({ default: (await import('./CodeEditor')).CodeEditor }));

const MIN_HEIGHT = 160;
const MAX_HEIGHT = 600;
const KEY_STEP = 20;

interface Props {
  /** Another formula gets its own text undo. */
  formulaKey: string;
  /** The dashboard variables the formula can read. */
  variables: readonly DashboardVariable[];
  /** The inputs the dashboard reads, which are suggested first. */
  dashboardInputs: readonly InputUse[];
  /** What the formula belongs to, e.g. `speed · Text`. */
  title: string;
  /** The kind of formula, e.g. `formula`. */
  mode: string;
  text: string;
  /** Why the formula cannot be changed; null when it can. */
  locked: string | null;
  /** The names the formula can read as `[variable.…]`. */
  variableNames: readonly string[];
  /** A place of `text` to select; each new object asks again. */
  reveal: { readonly position: number } | null;
  /** Whether the cursor goes into the text as the formula appears. */
  autoFocus: boolean;
  /** Whether the formula gives a colour. */
  colourSetting: boolean;
  /** `gesture` for changes that are an undo step apart from what is typed. */
  onChange: (text: string, gesture?: Gesture) => void;
  /** Null when there is no formula to remove. */
  onRemove: (() => void) | null;
  onClose: () => void;
  /** Null when it never computed. */
  result: ShownResult | null;
  /** What to say in place of a result. */
  notComputed: string;
  /** The test values, the same as in the Test values tab. */
  values: SetValues;
  onValuesChange: (values: SetValues) => void;
  /** For a formula whose result is formatted by a code. */
  format?: FormatField | null;
  /** For the formula of a colour, which can give a number for a colour scale instead. */
  scale?: ScaleField | null;
}

/** One formula, with its result and the test values of the inputs it reads. */
export const FormulaEditor = memo(function FormulaEditor({
  formulaKey,
  variables,
  dashboardInputs,
  title,
  mode,
  text,
  locked,
  variableNames,
  reveal,
  autoFocus,
  colourSetting,
  onChange,
  onRemove,
  onClose,
  result,
  notComputed,
  values,
  onValuesChange,
  format = null,
  scale = null,
}: Props) {
  const [height, setHeight] = useState(240);
  const added = scale === null ? 0 : CHOICE_HEIGHT + (scale.scale === null ? 0 : SCALE_HEIGHT);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);
  const clamp = (next: number) => Math.min(Math.max(next, MIN_HEIGHT), MAX_HEIGHT);
  const inputs = useMemo(() => formulaInputs(text), [text]);
  // A failure marked in the text is not said again beside it.
  const failure = locked === null ? (result?.failure ?? null) : null;
  const placed = failure !== null && textareaText(failure.source) === textareaText(text);
  // Nor is a problem said under the format code.
  const formatted = format === null ? undefined : result?.format;
  const said = [placed ? failure.reason : null, formatted?.reason];
  const beside =
    result === null
      ? null
      : { ...result, problems: result.problems.filter((problem) => !said.includes(problem)) };
  const [tab, setTab] = useState<string | null>('result');
  const reference = useReferenceView();
  const items = useMemo(() => referenceItems(variables), [variables]);
  const used = useMemo(
    () => new Set(dashboardInputs.map((input) => input.name)),
    [dashboardInputs],
  );
  const codeEditor = useRef<CodeEditorHandle>(null);
  const [marks, setMarks] = useState<{ of: string; list: readonly ListedMark[] }>({
    of: formulaKey,
    list: [],
  });
  const onMarks = useCallback(
    (list: readonly ListedMark[]) => {
      setMarks({ of: formulaKey, list });
    },
    [formulaKey],
  );
  const marksId = useId();
  const insert = useCallback((insertion: Insertion) => {
    codeEditor.current?.insert(insertion);
  }, []);
  const { show } = reference;
  const lookUp = useCallback(
    (name: FormulaName) => {
      setTab('reference');
      show(findReferenceItem(items, name)?.key ?? null, name.name);
    },
    [items, show],
  );
  const { showCodes } = reference;
  const resultType = result?.type;
  const showFormatCodes = () => {
    setTab('reference');
    showCodes(
      resultType === 'number' || resultType === 'duration' || resultType === 'date'
        ? resultType
        : null,
    );
  };
  // While a formula is open, F1 asks about its names and never opens the browser's help.
  useKeyDown((event) => {
    if (event.key === 'F1') event.preventDefault();
  });
  const border = '1px solid var(--mantine-color-default-border)';

  return (
    <Box
      component="section"
      aria-label="Formula editor"
      bg="var(--mantine-color-body)"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: height + added,
        maxHeight: '60%',
        flexShrink: 0,
        borderTop: '2px solid var(--mantine-primary-color-filled)',
      }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize formula editor"
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuenow={height}
        tabIndex={0}
        style={{ height: 5, flexShrink: 0, cursor: 'row-resize', touchAction: 'none' }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startY: event.clientY, startHeight: height };
        }}
        onPointerMove={(event) => {
          if (drag.current === null) return;
          const { startY, startHeight } = drag.current;
          setHeight(clamp(startHeight + startY - event.clientY));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') setHeight(clamp(height + KEY_STEP));
          else if (event.key === 'ArrowDown') setHeight(clamp(height - KEY_STEP));
        }}
      />
      <Group wrap="nowrap" gap="xs" px="sm" pb={4} style={{ borderBottom: border }}>
        <Title order={2} fz="sm" lineClamp={1} title={title}>
          {title}
        </Title>
        <Badge size="sm" variant="light" color="gray" style={{ flexShrink: 0 }}>
          {mode}
        </Badge>
        <Group wrap="nowrap" gap="xs" ml="auto" style={{ flexShrink: 0 }}>
          {onRemove !== null && (
            <Button size="compact-xs" variant="subtle" color="gray" onClick={onRemove}>
              Remove formula
            </Button>
          )}
          <Button size="compact-xs" variant="default" onClick={onClose}>
            Close
          </Button>
        </Group>
      </Group>
      {scale !== null && (
        // Scrolls in a low window, where the text keeps its room.
        <Box style={{ minHeight: 0, overflow: 'auto', borderBottom: border }}>
          <ColourScale key={formulaKey} field={scale} />
        </Box>
      )}
      <Box style={{ display: 'flex', flex: '1 0 6rem', minHeight: 0 }}>
        <Box style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
          {locked !== null && (
            <Text size="xs" px="sm" py={4} c="yellow">
              {locked}
            </Text>
          )}
          <Box style={{ flex: 1, minHeight: 0 }}>
            <Suspense
              fallback={
                <Text size="xs" p="sm">
                  Loading the editor…
                </Text>
              }
            >
              <CodeEditor
                key={formulaKey}
                ref={codeEditor}
                onLookUp={lookUp}
                value={text}
                readOnly={locked !== null}
                autoFocus={autoFocus}
                label="Formula text"
                onChange={onChange}
                colourSetting={colourSetting}
                items={items}
                used={used}
                values={values}
                variableNames={variableNames}
                failure={failure}
                reveal={reveal}
                onMarks={onMarks}
                describedBy={marksId}
              />
            </Suspense>
          </Box>
        </Box>
        <Tabs
          value={tab}
          onChange={setTab}
          keepMounted={false}
          w="40%"
          miw={220}
          maw={320}
          style={{
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            borderLeft: border,
          }}
        >
          {/* Also beside the text: its problem does not move the line being typed. */}
          {format !== null && (
            <FormatCodeField
              key={formulaKey}
              field={format}
              problem={formatted?.problem ?? null}
              onShowCodes={showFormatCodes}
            />
          )}
          <Tabs.List style={{ flexShrink: 0 }}>
            <Tabs.Tab value="result" fz="xs" py={6}>
              Result now
            </Tabs.Tab>
            <Tabs.Tab value="reference" fz="xs" py={6}>
              Reference
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="result" p="sm" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <Stack gap="xs">
              <Stack component="section" gap={4} aria-label="Result now">
                {beside === null ? (
                  <Text size="xs" style={{ whiteSpace: 'pre-line' }}>
                    {notComputed}
                  </Text>
                ) : (
                  <FormulaResult result={beside} />
                )}
              </Stack>
              {inputs.length > 0 && (
                <InputValues inputs={inputs} values={values} onChange={onValuesChange} />
              )}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="reference" style={{ flex: 1, minHeight: 0 }}>
            <ReferencePanel
              items={items}
              view={reference}
              values={values}
              onInsert={locked === null ? insert : null}
            />
          </Tabs.Panel>
          {/* Beside the text, which therefore never changes height as problems come and go. */}
          <MarkList
            id={marksId}
            marks={marks.of === formulaKey ? marks.list : []}
            onSelect={(mark) => {
              codeEditor.current?.select(mark);
            }}
          />
        </Tabs>
      </Box>
    </Box>
  );
});

function InputValues({
  inputs,
  values,
  onChange,
}: {
  inputs: readonly InputUse[];
  values: SetValues;
  onChange: (values: SetValues) => void;
}) {
  return (
    <Stack component="section" gap="xs" aria-label="Test values of this formula">
      <Title order={3} fz="xs" c="dimmed">
        Try it: inputs in this formula
      </Title>
      {inputs.map((input) => (
        <InputRow
          key={input.name}
          input={input}
          value={currentValue(input, values)}
          isSet={values.has(input.name)}
          onChange={(value) => {
            onChange(setTestValue(values, input.name, value));
          }}
          onReset={() => {
            onChange(resetTestValue(values, input.name));
          }}
        />
      ))}
    </Stack>
  );
}
