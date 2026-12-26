import { Button, Group, Text } from '@mantine/core';
import { useEffect, useState, type ComponentProps } from 'react';
import type { CodeEditor } from './CodeEditor';

type Editor = typeof CodeEditor;

// Kept once it has arrived: the next formula shows its text at once.
let arrived: Editor | null = null;

/** `CodeEditor`, a large piece of code, loaded when a formula is first opened. */
export function DeferredCodeEditor(props: ComponentProps<Editor>) {
  // Not React.lazy: React shows a lazy component with an update of the lowest priority, which the
  // live loop's updates can keep from ever running.
  const [Loaded, setLoaded] = useState(() => arrived);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Loaded !== null) return;
    let wanted = true;
    import('./CodeEditor').then(
      (module) => {
        arrived = module.CodeEditor;
        if (wanted) setLoaded(() => module.CodeEditor);
      },
      () => {
        if (wanted) setFailed(true);
      },
    );
    return () => {
      wanted = false;
    };
  }, [Loaded]);

  if (Loaded !== null) return <Loaded {...props} />;
  if (!failed) {
    return (
      <Text size="xs" p="sm">
        Loading the editor…
      </Text>
    );
  }
  return (
    <Group gap="xs" p="sm" role="alert">
      <Text size="xs" c="red">
        The editor could not be loaded. If the dashboard is not saved, export it first.
      </Text>
      {/* The browser remembers a failed import: only a new page can ask again. */}
      <Button
        size="compact-xs"
        variant="default"
        onClick={() => {
          window.location.reload();
        }}
      >
        Reload the page
      </Button>
    </Group>
  );
}
