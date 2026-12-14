import { useRef, useState } from 'react';
import { DashboardView } from './DashboardView';
import type { PickedFile } from './dropped-files';
import { loadPickedFiles, type LoadResult } from './load-dashboard';
import { OpenDashboard } from './OpenDashboard';

type State =
  | { status: 'empty' }
  | { status: 'loading' }
  | { status: 'loaded'; result: LoadResult; id: number };

export function App() {
  const [state, setState] = useState<State>({ status: 'empty' });
  const lastOpen = useRef(0);

  const open = (files: Promise<PickedFile[]>) => {
    const id = ++lastOpen.current;
    setState({ status: 'loading' });
    void files
      .then(loadPickedFiles)
      .catch((error: unknown): LoadResult => ({
        ok: false,
        error: `The files could not be read: ${String(error)}`,
      }))
      .then((result) => {
        // A later open supersedes this one.
        if (id === lastOpen.current) setState({ status: 'loaded', result, id });
      });
  };

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '0 1rem' }}>
      <h1>SimHub Dash Editor</h1>
      <OpenDashboard onOpen={open} />
      {state.status === 'loading' && <p>Loading…</p>}
      {state.status === 'loaded' &&
        (state.result.ok ? (
          <DashboardView
            key={state.id}
            dashboardPackage={state.result.dashboardPackage}
            warnings={state.result.warnings}
          />
        ) : (
          <p role="alert">Cannot open this dashboard: {state.result.error}</p>
        ))}
    </main>
  );
}
