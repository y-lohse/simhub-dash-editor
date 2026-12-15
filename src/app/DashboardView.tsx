import { useEffect, useState } from 'react';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { loadFonts, unloadFonts, type LoadedFonts } from '../renderer/font-faces';
import { fontWarnings } from '../renderer/font-resolution';
import { ItemTree } from './ItemTree';
import { ScreenCanvas } from './ScreenCanvas';

interface Props {
  dashboardPackage: DashboardPackage;
  warnings: string[];
}

interface ScreenRef {
  fileName: string;
  screenIndex: number;
}

/** Debug view of a loaded dashboard: metadata, warnings, screens, item tree and the canvas area. */
export function DashboardView({ dashboardPackage, warnings }: Props) {
  const { main, widgets } = dashboardPackage;
  const files = [main, ...widgets];
  const [selected, setSelected] = useState<ScreenRef>({ fileName: main.fileName, screenIndex: 0 });
  const fonts = useDashboardFonts(dashboardPackage);
  const allWarnings =
    fonts === null
      ? warnings
      : [...warnings, ...fonts.warnings, ...fontWarnings(dashboardPackage, fonts)];
  const selectedFile = files.find((file) => file.fileName === selected.fileName);
  const selectedScreen = selectedFile?.dashboard.Screens?.[selected.screenIndex];
  const title = [main.metadata?.Title, main.dashboard.Metadata?.Title].find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate !== '',
  );
  const { BaseWidth, BaseHeight } = main.dashboard;

  return (
    <>
      <section aria-label="Dashboard">
        <h2>{title ?? dashboardPackage.folderName}</h2>
        <dl style={{ display: 'grid', gridTemplateColumns: 'max-content auto', gap: '0 1rem' }}>
          <dt>Title</dt>
          <dd>{title ?? '(none)'}</dd>
          <dt>Folder</dt>
          <dd>{dashboardPackage.folderName}</dd>
          <dt>Main file</dt>
          <dd>{main.fileName}</dd>
          <dt>Base size</dt>
          <dd>
            {BaseWidth ?? '?'} × {BaseHeight ?? '?'}
          </dd>
        </dl>
      </section>

      <section aria-label="Warnings">
        <h3>Warnings ({allWarnings.length})</h3>
        {allWarnings.length > 0 && (
          <ul>
            {allWarnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        )}
      </section>

      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
        <nav aria-label="Screens" style={{ minWidth: '14rem' }}>
          <h3>Screens</h3>
          {files.map((file) => (
            <ScreenList
              key={file.fileName}
              file={file}
              isMain={file === main}
              selected={selected}
              onSelect={setSelected}
            />
          ))}
        </nav>

        <div style={{ flex: 1 }}>
          <section
            aria-label="Canvas"
            style={{ border: '1px solid gray', minHeight: '12rem', marginBottom: '1rem' }}
          >
            {fonts === null ? (
              <p>Loading fonts…</p>
            ) : (
              selectedFile !== undefined &&
              selectedScreen !== undefined && (
                <ScreenCanvas
                  dashboard={selectedFile.dashboard}
                  screen={selectedScreen}
                  fonts={fonts}
                />
              )
            )}
          </section>
          <section aria-label="Item tree">
            <h3>
              Items of {selected.fileName} ›{' '}
              {screenLabel(selectedScreen?.Name, selected.screenIndex)}
            </h3>
            <ItemTree items={selectedScreen?.Items ?? []} label="Items" />
          </section>
        </div>
      </div>
    </>
  );
}

/** The package's fonts, added to the page while it is shown; null until they are ready to draw. */
function useDashboardFonts(dashboardPackage: DashboardPackage): LoadedFonts | null {
  const [state, setState] = useState<{ owner: DashboardPackage; fonts: LoadedFonts } | null>(null);
  useEffect(() => {
    let current: LoadedFonts | null = null;
    let cancelled = false;
    void loadFonts(dashboardPackage.fonts, document.fonts).then((fonts) => {
      if (cancelled) {
        unloadFonts(fonts, document.fonts);
        return;
      }
      current = fonts;
      setState({ owner: dashboardPackage, fonts });
    });
    return () => {
      cancelled = true;
      if (current !== null) unloadFonts(current, document.fonts);
    };
  }, [dashboardPackage]);
  // Fonts of the previously shown package are already unloaded.
  return state?.owner === dashboardPackage ? state.fonts : null;
}

interface ScreenListProps {
  file: DashboardFile;
  isMain: boolean;
  selected: ScreenRef;
  onSelect: (screen: ScreenRef) => void;
}

function ScreenList({ file, isMain, selected, onSelect }: ScreenListProps) {
  const screens = file.dashboard.Screens ?? [];
  return (
    <>
      <h4 style={{ margin: '0.5rem 0' }}>
        {file.fileName} {isMain ? '(main)' : '(widget)'}
      </h4>
      {screens.length === 0 ? (
        <p>No screens.</p>
      ) : (
        <ul aria-label={`Screens of ${file.fileName}`}>
          {screens.map((screen, screenIndex) => {
            const isSelected =
              selected.fileName === file.fileName && selected.screenIndex === screenIndex;
            return (
              <li key={screenIndex}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  style={{ fontWeight: isSelected ? 'bold' : 'normal' }}
                  onClick={() => {
                    onSelect({ fileName: file.fileName, screenIndex });
                  }}
                >
                  {screenLabel(screen.Name, screenIndex)}
                </button>{' '}
                ({itemCount(screen.Items?.length ?? 0)})
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function itemCount(count: number): string {
  return `${String(count)} ${count === 1 ? 'item' : 'items'}`;
}

function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
