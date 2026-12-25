import { Alert, Button, Checkbox, Group, Loader, Stack, Text } from '@mantine/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FontFile } from '../model/dashboard';
import type { FontChange } from '../model/edit-fonts';
import { downloadFonts } from './download-fonts';
import { firstTicks, fontOptions } from './font-options';
import { FontSample } from './FontList';
import { fetchFamily, FontError, type CatalogueFont, type GoogleFile } from './google-fonts';
import { useKeptFocus } from './use-kept-focus';

const NO_FILES: readonly GoogleFile[] = [];

interface Props {
  /** Null when Google has no such family, or cannot be asked: `problem` says which. */
  font: CatalogueFont | null;
  problem: ReactNode;
  /** The dashboard's files of the family. */
  held: readonly FontFile[];
  /** The font goes to a text, which it can do without a change too. */
  applies: boolean;
  /** Null when there is no list to go back to. */
  onBack: (() => void) | null;
  onCancel: () => void;
  onChoose: (change: FontChange) => void;
}

/** The weights and italics of one family, to tick. */
export function FontWeights({ font, problem, held, applies, onBack, onCancel, onChoose }: Props) {
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ files: readonly GoogleFile[]; error: string | null } | null>(
    null,
  );
  const [ticks, setTicks] = useState<ReadonlySet<string> | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const saving = useRef<AbortController | null>(null);
  const root = useKeptFocus();

  useEffect(() => {
    if (font === null) return undefined;
    const controller = new AbortController();
    fetchFamily(font, controller.signal).then(
      (files) => {
        setRead({ files, error: null });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setRead({ files: NO_FILES, error: messageOf(error) });
      },
    );
    return () => {
      controller.abort();
    };
  }, [font, attempt]);
  // Closing the chooser stops what is being fetched, and nothing is added.
  useEffect(
    () => () => {
      saving.current?.abort();
    },
    [],
  );

  const options = useMemo(() => fontOptions(read?.files ?? NO_FILES, held), [read, held]);
  if (font !== null && read === null) {
    return (
      <Group ref={root} tabIndex={-1} gap="xs" role="status" style={{ outline: 'none' }}>
        <Loader size="xs" />
        <Text size="sm">Looking up the weights…</Text>
      </Group>
    );
  }
  const ticked = ticks ?? firstTicks(options);
  const changes = options.some((option) => ticked.has(option.key) !== option.held.length > 0);

  const save = async () => {
    const controller = new AbortController();
    saving.current = controller;
    setFailure(null);
    setProgress('Downloading…');
    try {
      const change = await downloadFonts(
        font,
        options,
        ticked,
        controller.signal,
        (done, total) => {
          setProgress(`Downloading file ${String(done + 1)} of ${String(total)}…`);
        },
      );
      onChoose(change);
    } catch (error) {
      if (controller.signal.aborted) return;
      setProgress(null);
      setFailure(messageOf(error));
    }
  };

  return (
    <Stack ref={root} tabIndex={-1} gap="sm" style={{ outline: 'none' }}>
      {font !== null && <FontSample font={font} size={34} text="0123456789 1:23.456" />}
      {problem}
      {read !== null && read.error !== null && (
        <Alert color="yellow" p="xs">
          <Text size="sm">{read.error}</Text>
          <Button
            size="compact-xs"
            variant="default"
            mt={4}
            onClick={() => {
              setRead(null);
              setTicks(null);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </Alert>
      )}
      {options.length > 0 && (
        <Checkbox.Group
          label="Weights and italics"
          value={[...ticked]}
          onChange={(value) => {
            setTicks(new Set(value));
          }}
        >
          <Stack gap={6} mt={4} mah="40vh" style={{ overflowY: 'auto' }}>
            {options.map(({ key, label }) => (
              <Checkbox
                key={key}
                size="xs"
                value={key}
                label={label}
                disabled={progress !== null}
              />
            ))}
          </Stack>
        </Checkbox.Group>
      )}
      {options.length > 0 && ticked.size === 0 && (
        <Text size="xs" c="yellow">
          Tick at least one.
        </Text>
      )}
      {failure !== null && (
        <Alert color="yellow" p="xs" role="alert">
          {failure}
        </Alert>
      )}
      <Group gap="sm">
        {onBack !== null && (
          <Button variant="subtle" onClick={onBack} disabled={progress !== null}>
            ← All fonts
          </Button>
        )}
        <Group gap="xs" ml="auto">
          <Text size="xs" c="dimmed" role="status">
            {progress}
          </Text>
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            loading={progress !== null}
            disabled={ticked.size === 0 || (!changes && !applies)}
            onClick={() => {
              void save();
            }}
          >
            {applies ? 'Use font' : held.length === 0 ? 'Add font' : 'Save'}
          </Button>
        </Group>
      </Group>
    </Stack>
  );
}

function messageOf(error: unknown): string {
  return error instanceof FontError ? error.message : 'Something went wrong. Try again.';
}
