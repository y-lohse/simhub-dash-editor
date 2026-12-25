import { Alert, Button, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { useEffect, useState, type ReactNode } from 'react';
import type { FontFile } from '../model/dashboard';
import {
  changedFonts,
  changeFonts,
  fontFamilies,
  fontNameOf,
  type FontChange,
} from '../model/edit-fonts';
import { FontList } from './FontList';
import { FontWeights } from './FontWeights';
import { fetchCatalogue, FontError, type CatalogueFont } from './google-fonts';
import type { Edit } from './open-document';
import { createSampleFonts, SampleFontsContext } from './sample-fonts';
import { useKeptFocus } from './use-kept-focus';

interface Props {
  opened: boolean;
  /** The dashboard's fonts. */
  files: readonly FontFile[];
  /** The family of the dashboard whose weights change; null to choose one first. */
  family: string | null;
  /** The font goes to a text. */
  applies: boolean;
  onClose: () => void;
  /** Called once everything is fetched, with the one change that adds it and its name for `Font`. */
  onChoose: (edit: Edit, name: string) => void;
}

/** Chooses a font of Google Fonts and its weights. Nothing goes over the network while closed. */
export function FontChooser({ opened, files, family, applies, onClose, onChoose }: Props) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={family === null ? 'Add font' : `Weights of ${family}`}
      closeButtonProps={{ 'aria-label': 'Close' }}
      centered
      size="lg"
    >
      {/* Mounted with the dialog, so that it starts over each time. */}
      <Chooser
        files={files}
        family={family}
        applies={applies}
        onClose={onClose}
        onChoose={onChoose}
      />
    </Modal>
  );
}

type Catalogue = { fonts: readonly CatalogueFont[] } | { error: string };

function Chooser({ files, family, applies, onClose, onChoose }: Omit<Props, 'opened'>) {
  const root = useKeptFocus();
  const [samples] = useState(() => createSampleFonts(document.fonts));
  const [attempt, setAttempt] = useState(0);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [picked, setPicked] = useState<CatalogueFont | null>(null);
  useEffect(
    () => () => {
      samples.release();
    },
    [samples],
  );
  useEffect(() => {
    const controller = new AbortController();
    fetchCatalogue(controller.signal).then(
      (fonts) => {
        setCatalogue({ fonts });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogue({
          error: error instanceof FontError ? error.message : 'Something went wrong. Try again.',
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [attempt]);

  const families = fontFamilies(files);
  const heldOf = (name: string) =>
    families.find((each) => each.readable && each.family.toLowerCase() === name.toLowerCase())
      ?.files ?? [];
  const choose = (change: FontChange) => {
    const after = changedFonts([...files], change);
    const [added] = change.add;
    const held = heldOf(picked?.family ?? family ?? '');
    const kept = held.find(({ path }) => !change.remove.includes(path));
    const bytes = added?.bytes ?? kept?.bytes;
    const name = bytes === undefined ? null : fontNameOf(after, bytes);
    if (name !== null) onChoose((current) => changeFonts(current, change), name);
    onClose();
  };

  const framed = (content: ReactNode) => (
    <div ref={root} tabIndex={-1} style={{ outline: 'none' }}>
      {content}
    </div>
  );
  if (catalogue === null) {
    return framed(
      <Group gap="xs" role="status">
        <Loader size="xs" />
        <Text size="sm">Loading the list of Google Fonts…</Text>
      </Group>,
    );
  }
  const problem = 'error' in catalogue && (
    <Alert color="yellow" p="xs">
      <Text size="sm">{catalogue.error}</Text>
      <Button
        size="compact-xs"
        variant="default"
        mt={4}
        onClick={() => {
          setCatalogue(null);
          setAttempt(attempt + 1);
        }}
      >
        Try again
      </Button>
    </Alert>
  );
  const fonts = 'fonts' in catalogue ? catalogue.fonts : [];
  const font =
    family === null
      ? picked
      : (fonts.find((each) => each.family.toLowerCase() === family.toLowerCase()) ?? null);

  return framed(
    <SampleFontsContext value={samples}>
      {font !== null || family !== null ? (
        <Stack gap="xs">
          {family === null && <Text fw={500}>{font?.family}</Text>}
          <FontWeights
            font={font}
            problem={
              problem !== false
                ? problem
                : font === null && (
                    <Text size="sm">
                      Google Fonts has no “{family}”, so weights can only be taken out.
                    </Text>
                  )
            }
            held={heldOf(font?.family ?? family ?? '')}
            applies={applies}
            onBack={
              family === null
                ? () => {
                    setPicked(null);
                  }
                : null
            }
            onCancel={onClose}
            onChoose={choose}
          />
        </Stack>
      ) : problem !== false ? (
        problem
      ) : (
        <FontList
          fonts={fonts}
          held={new Set(families.map((each) => each.family.toLowerCase()))}
          onPick={setPicked}
        />
      )}
    </SampleFontsContext>,
  );
}
