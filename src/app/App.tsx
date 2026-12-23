import { Alert, Box, Button, Group, Stack, Text, Title } from '@mantine/core';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { DashboardView } from './DashboardView';
import { droppedFiles, type PickedFile } from './dropped-files';
import { loadPickedFiles, type LoadResult } from './load-dashboard';
import { editDocument, type OpenDocument } from './open-document';
import { OpenDashboard } from './OpenDashboard';

export function App() {
  // The open dashboard stays while another one loads, and when that one cannot be opened.
  const [opened, setOpened] = useState<OpenDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastOpen = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const open = (files: Promise<PickedFile[]>) => {
    const id = ++lastOpen.current;
    setLoading(true);
    setError(null);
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
        if (result.ok) {
          setOpened({
            id,
            dashboardPackage: result.dashboardPackage,
            warnings: result.warnings,
          });
        } else {
          setError(result.error);
        }
      });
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
      Cannot open this dashboard: {error}
    </Alert>
  );

  return (
    <Box
      h="100dvh"
      pos="relative"
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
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
        if (!hasFiles(event)) return;
        event.preventDefault();
        open(droppedFiles(event.dataTransfer));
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
      {opened === null ? (
        <Stack component="main" align="center" justify="center" gap="lg" p="md" h="100%">
          <Title order={1}>SimHub Dash Editor</Title>
          <OpenDashboard dragging={dragging}>
            <Group justify="center">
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
          <DashboardView
            key={opened.id}
            dashboardPackage={opened.dashboardPackage}
            warnings={opened.warnings}
            onEdit={(edit) => {
              setOpened((document) => editDocument(document, opened.id, edit));
            }}
            onOpenFile={openFile}
            onOpenFolder={openFolder}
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
