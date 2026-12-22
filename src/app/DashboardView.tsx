import { useCallback, useEffect, useMemo, useState } from 'react';
import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { writeSimhubdash } from '../model/export-package';
import { findDashboardInputs } from '../model/input-finder';
import { loadFonts, unloadFonts, type LoadedFonts } from '../renderer/font-faces';
import { fontWarnings } from '../renderer/font-resolution';
import { decodeImageBitmap, loadDashboardImages, type LoadedImages } from '../renderer/images';
import { browserScreenAssets } from '../renderer/browser-screen-assets';
import { FormulaProblems } from './FormulaProblems';
import { InspectorTab } from './InspectorTab';
import { ItemTree } from './ItemTree';
import { itemAtPath, problemItemPath } from './problem-item';
import { ScreenCanvas } from './ScreenCanvas';
import { hardwareFields, hardwareTestValues } from './hardware-values';
import { SidePanel } from './SidePanel';
import { localDateTicks } from './temporal-text';
import { NO_SET_VALUES, testValuesFor, type SetValues } from './test-values';
import { TestValuesPanel } from './TestValuesPanel';
import { useItemInspection } from './use-item-inspection';
import { useLiveScreen } from './use-live-screen';

interface Props {
  dashboardPackage: DashboardPackage;
  warnings: string[];
}

interface ScreenRef {
  fileName: string;
  screenIndex: number;
}

interface ItemRef {
  screen: ScreenRef;
  path: string;
}

/** Debug view of a loaded dashboard: metadata, warnings, screens, item tree and the canvas area. */
export function DashboardView({ dashboardPackage, warnings }: Props) {
  const { main, widgets } = dashboardPackage;
  const files = [main, ...widgets];
  const [selected, setSelected] = useState<ScreenRef>({ fileName: main.fileName, screenIndex: 0 });
  const fonts = useDashboardFonts(dashboardPackage);
  const images = useDashboardImages(dashboardPackage);
  const allWarnings = [
    ...warnings,
    ...(fonts === null ? [] : [...fonts.warnings, ...fontWarnings(dashboardPackage, fonts)]),
    ...(images === null ? [] : [...images.values()].flatMap((loaded) => loaded.warnings)),
  ];
  const selectedFile = files.find((file) => file.fileName === selected.fileName);
  const selectedScreen = selectedFile?.dashboard.Screens?.[selected.screenIndex];
  // This view is remounted for each opened dashboard, so its values start over.
  const [setValues, setSetValues] = useState<SetValues>(NO_SET_VALUES);
  const [field, setField] = useState<readonly LeaderboardCar[]>(createDefaultLeaderboardField);
  const [setHardware, setSetHardware] = useState<SetValues>(NO_SET_VALUES);
  const { inputs, hardware } = useMemo(
    () => findDashboardInputs(dashboardPackage),
    [dashboardPackage],
  );
  const hardwareList = useMemo(() => hardwareFields(hardware), [hardware]);
  const testValuesAt = useCallback(
    (wallClock: Date) => {
      const nowTicks = localDateTicks(wallClock);
      return {
        ...testValuesFor(inputs, setValues, nowTicks),
        hardware: hardwareTestValues(setHardware, nowTicks),
        field,
      };
    },
    [inputs, setValues, setHardware, field],
  );
  const [tab, setTab] = useState<string | null>('inputs');
  const [selectedItem, setSelectedItem] = useState<ItemRef | null>(null);
  const screenItems = selectedScreen?.Items ?? [];
  const selectedPath =
    selectedItem?.screen.fileName === selected.fileName &&
    selectedItem.screen.screenIndex === selected.screenIndex
      ? selectedItem.path
      : null;
  const inspection = useItemInspection(
    selected.fileName,
    selected.screenIndex,
    selectedPath,
    selectedPath === null ? undefined : itemAtPath(screenItems, selectedPath),
  );
  const selectItem = (path: string) => {
    setSelectedItem({ screen: selected, path });
  };
  const { frame: live, variables } = useLiveScreen(
    dashboardPackage,
    selectedFile,
    selectedScreen,
    testValuesAt,
    inspection.sample,
  );
  const loadedAssets = useMemo(
    () =>
      selectedFile === undefined || fonts === null || images === null
        ? null
        : browserScreenAssets(dashboardPackage, selectedFile, fonts, images),
    [dashboardPackage, selectedFile, fonts, images],
  );
  const widgetScreens = live?.widgets;
  const layerCopies = live?.layerCopies;
  const assets = useMemo(
    () =>
      loadedAssets === null || widgetScreens === undefined || layerCopies === undefined
        ? null
        : { ...loadedAssets, widgetScreens, layerCopies },
    [loadedAssets, widgetScreens, layerCopies],
  );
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
        <button
          type="button"
          onClick={() => {
            downloadSimhubdash(dashboardPackage);
          }}
        >
          Export .simhubdash
        </button>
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
            ) : images === null ? (
              <p>Loading images…</p>
            ) : (
              selectedFile !== undefined &&
              live !== null &&
              assets !== null && (
                <ScreenCanvas
                  dashboard={selectedFile.dashboard}
                  screen={live.screen}
                  assets={assets}
                />
              )
            )}
          </section>
          <FormulaProblems
            problems={live?.problems ?? []}
            itemPathOf={(problem) => problemItemPath(screenItems, problem)}
            onSelectItem={(path) => {
              selectItem(path);
              setTab('inspector');
            }}
          />
          <section aria-label="Item tree">
            <h3>
              Items of {selected.fileName} ›{' '}
              {screenLabel(selectedScreen?.Name, selected.screenIndex)}
            </h3>
            <ItemTree
              items={screenItems}
              label="Items"
              selected={selectedPath}
              onSelect={selectItem}
            />
          </section>
        </div>

        <SidePanel label="Test values">
          <TestValuesPanel
            inputs={inputs}
            values={setValues}
            onChange={setSetValues}
            hardware={hardwareList}
            hardwareValues={setHardware}
            onHardwareChange={setSetHardware}
            variables={variables}
            field={field}
            onFieldChange={setField}
            tab={tab}
            onTabChange={setTab}
            inspector={
              <InspectorTab
                inspected={inspection.inspected}
                shown={inspection.shown}
                problems={live?.problems ?? []}
              />
            }
          />
        </SidePanel>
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

/** Each dashboard file's decoded images, by file name; null until they are all decoded. */
function useDashboardImages(
  dashboardPackage: DashboardPackage,
): ReadonlyMap<string, LoadedImages<ImageBitmap>> | null {
  const [state, setState] = useState<{
    owner: DashboardPackage;
    images: ReadonlyMap<string, LoadedImages<ImageBitmap>>;
  } | null>(null);
  useEffect(() => {
    let current: ReadonlyMap<string, LoadedImages<ImageBitmap>> = new Map();
    let cancelled = false;
    void loadDashboardImages(dashboardPackage, decodeImageBitmap).then((images) => {
      if (cancelled) {
        closeImages(images);
        return;
      }
      current = images;
      setState({ owner: dashboardPackage, images });
    });
    return () => {
      cancelled = true;
      closeImages(current);
    };
  }, [dashboardPackage]);
  // Images of the previously shown package are already closed.
  return state?.owner === dashboardPackage ? state.images : null;
}

function closeImages(images: ReadonlyMap<string, LoadedImages<ImageBitmap>>): void {
  for (const loaded of images.values()) {
    for (const { bitmap } of loaded.images.values()) bitmap.close();
  }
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

/** Downloads the package as `<folder>.simhubdash`. */
function downloadSimhubdash(dashboardPackage: DashboardPackage): void {
  const bytes = writeSimhubdash(dashboardPackage);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${dashboardPackage.folderName}.simhubdash`;
  link.click();
  URL.revokeObjectURL(url);
}
