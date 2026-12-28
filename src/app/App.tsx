import { Alert, Box, Button, Group, Stack, Text, Title } from '@mantine/core';
import {
  useCallback,
  useLayoutEffect,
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
import { loadPickedFiles, type LoadResult } from './load-dashboard';
import {
  changeDocument,
  changeTestState,
  createdDocument,
  editDocument,
  editGuides,
  hasUnexportedChanges,
  markExported,
  newDocument,
  type GuideEdit,
  type OpenDocument,
} from './open-document';
import { NewDashboardDialog, type NewDashboardValues } from './NewDashboardDialog';
import { OpenDashboard } from './OpenDashboard';
import { ReplaceDialog } from './ReplaceDialog';
import { SaveContext } from './save-context';
import { useExport } from './use-export';
import { useSaving } from './use-saving';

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
  // An export held back by formulas with errors, and whether it was to open another dashboard.
  const [warned, setWarned] = useState<{ errors: number; thenReplace: boolean } | null>(null);
  const latest = useRef(opened);
  const latestNext = useRef(next);
  useLayoutEffect(() => {
    latest.current = opened;
    latestNext.current = next;
  }, [opened, next]);
  const { takeMoment, run: runExport, notice, dismiss } = useExport();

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
  const saveStatus = useSaving(opened, onRestored);

  const open = (files: Promise<PickedFile[]>) => {
    const id = ++lastOpen.current;
    setLoading(true);
    setError(null);
    setNext(null);
    setWarned(null);
    setCreating(false);
    void files
      .then(loadPickedFiles)
      .catch((reason: unknown): LoadResult => ({
        ok: false,
        error: `The files could not be read: ${String(reason)}`,
      }))
      .then((result) => {
        // A later open supersedes this one.
        if (id !== lastOpen.current) return;
        setLoading(false);
        if (!result.ok) {
          setError(`Cannot open this dashboard: ${result.error}`);
          return;
        }
        replaceWith(newDocument(id, result.dashboardPackage, result.warnings), 'open');
      });
  };

  // Asks first when the open dashboard has changes that were not exported.
  const replaceWith = (document: OpenDocument, action: 'open' | 'create') => {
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
    replaceWith(createdDocument(id, dashboardPackage), 'create');
  };
  const askNew = () => {
    setCreating(true);
  };

  const openedId = opened?.id;
  // Stable, so that the keys are not listened to anew on every render.
  const changeHistory = useCallback(
    (change: (history: History) => History) => {
      // Undo keys still arrive while the question is open.
      if (openedId === undefined || creating || next !== null || warned !== null) return;
      setOpened((document) => changeDocument(document, openedId, change));
    },
    [openedId, creating, next, warned],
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
  const openFile = () => {
    fileInput.current?.click();
  };
  const openFolder = () => {
    folderInput.current?.click();
  };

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
        if (!restoring) open(droppedFiles(event.dataTransfer));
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
          {loading && <Text>Loading…</Text>}
          {errorAlert}
        </Stack>
      ) : (
        <>
          <SaveContext value={saveStatus}>
            <DashboardView
              key={opened.id}
              dashboardPackage={opened.history.present.dashboardPackage}
              guides={opened.history.present.guides}
              onEditGuides={changeGuides}
              warnings={opened.warnings}
              testState={opened.testState}
              onTestStateChange={(change) => {
                setOpened((document) => changeTestState(document, opened.id, change));
              }}
              saveStatus={saveStatus}
              onExport={() => {
                requestExport(false);
              }}
              takeMomentRef={takeMoment}
              onEdit={(edit, gesture) => {
                setOpened((document) => editDocument(document, opened.id, edit, gesture));
              }}
              onHistory={changeHistory}
              onNew={askNew}
              onOpenFile={openFile}
              onOpenFolder={openFolder}
            />
          </SaveContext>
          <ReplaceDialog
            action={replacing}
            asking={next !== null && warned === null}
            onCancel={() => {
              setNext(null);
            }}
            onDiscard={replace}
            onExport={() => {
              requestExport(true);
            }}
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
