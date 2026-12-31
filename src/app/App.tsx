import { Alert, Box, Button, Group, Stack, Text, Title } from '@mantine/core';
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { DashboardView } from './DashboardView';
import { droppedFiles, type PickedFile } from './dropped-files';
import { countFormulaErrors } from '../model/formula-errors';
import { dashboardNameProblem, newDashboard } from '../model/new-dashboard';
import { ExportWarning } from './ExportWarning';
import type { Gesture, History } from './history';
import { ChangedOutsideDialog } from './ChangedOutsideDialog';
import { emptyPlace, openPlace } from './known-files';
import { loadPickedFiles } from './load-dashboard';
import {
  changeDocument,
  changeTestState,
  createdDocument,
  editDocument,
  editGuides,
  hasUnexportedChanges,
  markExported,
  newDocument,
  type Edit,
  type GuideEdit,
  type OpenDocument,
} from './open-document';
import { NewDashboardDialog, type NewDashboardValues } from './NewDashboardDialog';
import { OpenDashboard } from './OpenDashboard';
import { droppedPlace, newFolderProblem, pickFile, pickFolder, savesToFiles } from './pick-place';
import type { Place } from './place';
import { ReplaceDialog } from './ReplaceDialog';
import { SaveContext } from './save-context';
import type { SaveStatus } from './saver';
import type { TestState } from './test-state';
import { useExport } from './use-export';
import { useFileSaving } from './use-file-saving';
import { useSaving } from './use-saving';
import { useStableCallback } from './use-stable-callback';

// Drawing it takes long enough to be seen, so it is drawn only for what it shows: not when a save
// starts or ends.
const Editor = memo(DashboardView);
const SAVED: SaveStatus = { kind: 'saved' };

export function App() {
  // The open dashboard stays while another one loads, and when that one cannot be opened.
  const [opened, setOpened] = useState<OpenDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastOpen = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  // Until the browser's storage is read, it is not known whether to show the start page.
  const [restoring, setRestoring] = useState(true);
  // A loaded dashboard waiting for the user's answer before it replaces the open one.
  const [next, setNext] = useState<OpenDocument | null>(null);
  // Kept while the question closes, so that its words stay.
  const [replacing, setReplacing] = useState<'open' | 'create'>('open');
  const [creating, setCreating] = useState(false);
  // The folder a new dashboard is made in; null where the browser cannot save to one.
  const [newPlace, setNewPlace] = useState<Place | null>(null);
  // An export held back by formulas with errors, and whether it was to open another dashboard.
  const [warned, setWarned] = useState<{ errors: number; thenReplace: boolean } | null>(null);
  const latest = useRef(opened);
  const latestNext = useRef(next);
  useLayoutEffect(() => {
    latest.current = opened;
    latestNext.current = next;
  }, [opened, next]);
  const { takeMoment, run: runExport, notice, dismiss } = useExport();
  const onUnreadable = useCallback((reason: string) => {
    setError(`Cannot open the version on disk: ${reason}`);
  }, []);
  const fileSaving = useFileSaving(opened, setOpened, takeMoment, onUnreadable);
  const changedOutside = fileSaving.status?.kind === 'changed-outside';

  const onRestored = useCallback((document: OpenDocument | null, reason: string | null) => {
    setRestoring(false);
    setOpened(document);
    if (reason !== null) {
      setError(
        `Cannot open the dashboard saved in this browser: ${reason} ` +
          'It stays saved until you open another one.',
      );
    }
  }, []);
  const saveStatus = useSaving(opened, onRestored, fileSaving.stored);

  const open = (source: Promise<Place | PickedFile[]>) => {
    const id = ++lastOpen.current;
    setLoading(true);
    setError(null);
    setNext(null);
    setWarned(null);
    setCreating(false);
    void source
      .then(async (picked) => {
        // First, as it may be the same files that are opened again.
        await fileSaving.settle();
        return Array.isArray(picked)
          ? { ...(await loadPickedFiles(picked)), opened: null }
          : openPlace(picked);
      })
      .catch((reason: unknown) => ({
        ok: false as const,
        error: `The files could not be read: ${String(reason)}`,
      }))
      .then((result) => {
        // A later open supersedes this one.
        if (id !== lastOpen.current) return;
        if (!result.ok) {
          setLoading(false);
          setError(`Cannot open this dashboard: ${result.error}`);
          return;
        }
        const document = newDocument(id, result.dashboardPackage, result.warnings);
        void replaceWith({ ...document, place: result.opened }, 'open');
      });
  };

  // Asks first when the open dashboard has changes that no file of the user holds.
  const replaceWith = async (document: OpenDocument, action: 'open' | 'create') => {
    await fileSaving.settle();
    if (document.id !== lastOpen.current) return;
    setLoading(false);
    if (latest.current !== null && hasUnexportedChanges(latest.current)) {
      setReplacing(action);
      setNext(document);
    } else setOpened(document);
  };

  const create = (values: NewDashboardValues) => {
    // Also supersedes a dashboard that is still loading.
    const id = ++lastOpen.current;
    setLoading(false);
    setError(null);
    setCreating(false);
    const dashboardPackage = newDashboard({
      ...values,
      dashboardId: crypto.randomUUID(),
      screenId: crypto.randomUUID(),
    });
    const place = newPlace === null ? null : emptyPlace(newPlace);
    void replaceWith({ ...createdDocument(id, dashboardPackage), place }, 'create');
  };
  /** Opens Chrome's dialog, which only a click may do; a cancelled one changes nothing. */
  const pick = (picking: Promise<Place | null>, onPicked: (place: Place) => unknown) => {
    void picking
      .then((place) => (place === null ? null : onPicked(place)))
      .catch((reason: unknown) => {
        setError(`Cannot open this: ${String(reason)}`);
      });
  };
  const askNew = () => {
    if (!savesToFiles()) {
      setNewPlace(null);
      setCreating(true);
      return;
    }
    pick(pickFolder(), async (place) => {
      const problem = await newFolderProblem(place);
      setError(problem);
      if (problem !== null) return;
      setNewPlace(place);
      setCreating(true);
    });
  };

  const openedId = opened?.id;
  // Stable, so that the keys are not listened to anew on every render.
  const changeHistory = useCallback(
    (change: (history: History) => History) => {
      // Undo keys still arrive while the question is open.
      if (openedId === undefined || creating || next !== null || warned !== null) return;
      if (changedOutside) return;
      setOpened((document) => changeDocument(document, openedId, change));
    },
    [openedId, creating, next, warned, changedOutside],
  );

  const changeGuides = useCallback(
    (edit: GuideEdit, gesture?: Gesture) => {
      if (openedId === undefined) return;
      setOpened((document) => editGuides(document, openedId, edit, gesture));
    },
    [openedId],
  );

  const replace = () => {
    setOpened(next);
    setNext(null);
  };
  const exportOpened = (thenReplace: boolean) => {
    if (opened === null) return;
    const { dashboardPackage } = opened.history.present;
    const onMade = () => {
      // Rendered at once, which starts saving it as exported.
      flushSync(() => {
        setOpened((document) => markExported(document, opened.id, dashboardPackage));
      });
    };
    void runExport(opened, onMade).then((done) => {
      if (!done) return;
      // Unless the question was answered otherwise meanwhile.
      if (thenReplace && latestNext.current === next) replace();
    });
  };
  const requestExport = (thenReplace: boolean) => {
    if (opened === null) return;
    const errors = countFormulaErrors(opened.history.present.dashboardPackage);
    if (errors > 0) setWarned({ errors, thenReplace });
    else exportOpened(thenReplace);
  };

  const openInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // Reset so that choosing the same file again still fires a change.
    event.target.value = '';
    if (files.length === 0) return;
    open(
      Promise.resolve(files.map((file) => ({ path: file.webkitRelativePath || file.name, file }))),
    );
  };
  const openPicked = (place: Place) => {
    open(Promise.resolve(place));
  };
  const openFile = () => {
    if (savesToFiles()) pick(pickFile(), openPicked);
    else fileInput.current?.click();
  };
  const openFolder = () => {
    if (savesToFiles()) pick(pickFolder(), openPicked);
    else folderInput.current?.click();
  };

  const onNew = useStableCallback(askNew);
  const onOpenFile = useStableCallback(openFile);
  const onOpenFolder = useStableCallback(openFolder);
  const onExport = useStableCallback(() => {
    requestExport(false);
  });
  const onEdit = useCallback(
    (edit: Edit, gesture?: Gesture) => {
      if (openedId === undefined) return;
      setOpened((document) => editDocument(document, openedId, edit, gesture));
    },
    [openedId],
  );
  const onTestStateChange = useCallback(
    (change: Partial<TestState>) => {
      if (openedId === undefined) return;
      setOpened((document) => changeTestState(document, openedId, change));
    },
    [openedId],
  );
  const fileName = opened?.place?.place.name;
  const { status: fileStatus, allow } = fileSaving;
  const fileProblem =
    fileStatus?.kind === 'failed' || fileStatus?.kind === 'not-allowed' ? fileStatus : null;
  const userFile = useMemo(
    () =>
      fileName === undefined ? null : { name: fileName, problem: fileProblem, onAllow: allow },
    [fileName, fileProblem, allow],
  );

  // Only file drags: text dragged within a field keeps its default behaviour.
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  const errorAlert = error !== null && (
    <Alert
      color="red"
      variant="filled"
      withCloseButton
      closeButtonLabel="Dismiss"
      onClose={() => {
        setError(null);
      }}
    >
      {error}
    </Alert>
  );

  return (
    <Box
      h="100dvh"
      pos="relative"
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      // For tests to wait on; absent while no dashboard is open, so that loading is not "saved".
      data-save-state={opened === null ? undefined : saveStatus.kind}
      data-file-state={opened?.place == null ? undefined : (fileSaving.status?.kind ?? 'opening')}
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        const to = event.relatedTarget;
        if (!(to instanceof Node && event.currentTarget.contains(to))) setDragging(false);
      }}
      onDrop={(event) => {
        setDragging(false);
        // Images dropped on the canvas or their list are taken there.
        if (!hasFiles(event) || event.defaultPrevented) return;
        event.preventDefault();
        if (restoring) return;
        // Both take what they need from the event now.
        const readFiles = droppedFiles(event.dataTransfer);
        const dropped = droppedPlace(event.dataTransfer);
        open(dropped.then<Place | PickedFile[]>((place) => place ?? readFiles()));
      }}
    >
      <input
        ref={fileInput}
        type="file"
        accept=".simhubdash"
        aria-label="Open a .simhubdash file"
        hidden
        onChange={openInput}
      />
      <input
        ref={(input) => {
          folderInput.current = input;
          if (input !== null) input.webkitdirectory = true;
        }}
        type="file"
        aria-label="Open a dashboard folder"
        hidden
        onChange={openInput}
      />
      <NewDashboardDialog
        opened={creating}
        title="New dashboard"
        folderName={newPlace?.name ?? null}
        nameProblemOf={dashboardNameProblem}
        onCancel={() => {
          setCreating(false);
        }}
        onCreate={create}
      />
      {restoring ? (
        <Text m="auto">Loading…</Text>
      ) : opened === null ? (
        <Stack component="main" align="center" justify="center" gap="lg" p="md" h="100%">
          <Title order={1}>SimHub Dash Editor</Title>
          <OpenDashboard dragging={dragging}>
            <Group justify="center">
              <Button onClick={askNew}>New dashboard…</Button>
              <Button onClick={openFile}>Open .simhubdash…</Button>
              <Button variant="default" onClick={openFolder}>
                Open folder…
              </Button>
            </Group>
          </OpenDashboard>
          {!savesToFiles() && (
            <Text size="sm" c="dimmed" ta="center">
              This browser cannot save dashboards to your files, which Chrome and Edge can.
            </Text>
          )}
          {loading && <Text>Loading…</Text>}
          {errorAlert}
        </Stack>
      ) : (
        <>
          <SaveContext value={saveStatus}>
            <Editor
              key={opened.id}
              dashboardPackage={opened.history.present.dashboardPackage}
              guides={opened.history.present.guides}
              onEditGuides={changeGuides}
              warnings={opened.warnings}
              testState={opened.testState}
              onTestStateChange={onTestStateChange}
              saveStatus={saveStatus.kind === 'failed' ? saveStatus : SAVED}
              userFile={userFile}
              onExport={onExport}
              takeMomentRef={takeMoment}
              onEdit={onEdit}
              onHistory={changeHistory}
              onNew={onNew}
              onOpenFile={onOpenFile}
              onOpenFolder={onOpenFolder}
            />
          </SaveContext>
          <ReplaceDialog
            action={replacing}
            asking={next !== null && warned === null}
            unsavedTo={opened.place?.place.name ?? null}
            onCancel={() => {
              setNext(null);
            }}
            onDiscard={replace}
            onExport={() => {
              requestExport(true);
            }}
          />
          <ChangedOutsideDialog
            asking={changedOutside && next === null}
            name={opened.place?.place.name ?? ''}
            onChoose={fileSaving.choose}
          />
          <ExportWarning
            errors={warned?.errors ?? 0}
            onCancel={() => {
              setWarned(null);
            }}
            onExport={() => {
              setWarned(null);
              if (warned !== null) exportOpened(warned.thenReplace);
            }}
          />
          <Stack
            pos="absolute"
            top={56}
            left="50%"
            maw="90%"
            gap="xs"
            style={{ transform: 'translateX(-50%)', zIndex: 400 }}
          >
            {loading && <Alert variant="filled">Loading…</Alert>}
            {errorAlert}
            {fileSaving.notice !== null && (
              <Alert
                variant="filled"
                withCloseButton
                closeButtonLabel="Dismiss"
                onClose={fileSaving.dismiss}
              >
                {fileSaving.notice}
              </Alert>
            )}
            {notice !== null && (
              <Alert
                color="yellow"
                variant="filled"
                autoContrast
                withCloseButton
                closeButtonLabel="Dismiss"
                onClose={dismiss}
              >
                {notice}
              </Alert>
            )}
          </Stack>
          {dragging && (
            <Box
              pos="absolute"
              style={{
                inset: 0,
                zIndex: 500,
                pointerEvents: 'none',
                border: '3px dashed var(--mantine-primary-color-filled)',
              }}
            />
          )}
        </>
      )}
    </Box>
  );
}
