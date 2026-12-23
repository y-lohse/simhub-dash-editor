import { Box, Tabs, Text, Title } from '@mantine/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import type { LiveState } from '../live/live-state';
import type { GameState } from '../live/screen-choice';
import type { DashboardPackage } from '../model/dashboard';
import { writeSimhubdash } from '../model/export-package';
import { findDashboardInputs } from '../model/input-finder';
import { loadFonts, unloadFonts, type LoadedFonts } from '../renderer/font-faces';
import { fontWarnings } from '../renderer/font-resolution';
import { decodeImageBitmap, loadDashboardImages, type LoadedImages } from '../renderer/images';
import { browserScreenAssets } from '../renderer/browser-screen-assets';
import { FormulaProblems } from './FormulaProblems';
import { InspectorTab } from './InspectorTab';
import { ItemTree } from './ItemTree';
import { withLiveFrame } from './live-screen-assets';
import { itemAtPath, problemItemPath } from './problem-item';
import { ScreenCanvas } from './ScreenCanvas';
import { ScreenList, screenLabel } from './ScreenList';
import { ScreenProblems } from './ScreenProblems';
import { ProblemSection, StatusLine } from './StatusLine';
import { TopBar } from './TopBar';
import { sameScreen, type ScreenRef } from './shown-screen';
import { hardwareFields, hardwareTestValues } from './hardware-values';
import { SidePanel } from './SidePanel';
import { localDateTicks } from './temporal-text';
import { NO_SET_VALUES, testValuesFor, type SetValues } from './test-values';
import { TestValuesPanel } from './TestValuesPanel';
import { useCanvasView } from './use-canvas-view';
import { useItemInspection } from './use-item-inspection';
import { useLiveScreen } from './use-live-screen';

interface Props {
  dashboardPackage: DashboardPackage;
  warnings: string[];
  onOpenFile: () => void;
  onOpenFolder: () => void;
}

interface ItemRef {
  screen: ScreenRef;
  path: string;
}

/** The editor of a loaded dashboard: top bar, screens and items, canvas, properties and test values. */
export function DashboardView({ dashboardPackage, warnings, onOpenFile, onOpenFolder }: Props) {
  const { main, widgets } = dashboardPackage;
  const files = [main, ...widgets];
  const [selected, setSelected] = useState<ScreenRef>({ fileName: main.fileName, screenIndex: 0 });
  const [auto, setAuto] = useState(true);
  const [gameState, setGameState] = useState<GameState>('driving');
  const fonts = useDashboardFonts(dashboardPackage);
  const images = useDashboardImages(dashboardPackage);
  const allWarnings = [
    ...warnings,
    ...(fonts === null ? [] : [...fonts.warnings, ...fontWarnings(dashboardPackage, fonts)]),
    ...(images === null ? [] : [...images.values()].flatMap((loaded) => loaded.warnings)),
  ];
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
  const [tab, setTab] = useState<string | null>('properties');
  const [preview, setPreview] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [drawWarnings, setDrawWarnings] = useState<readonly string[]>([]);
  // Every draw reports; only a change re-renders.
  const onDrawWarnings = useCallback((next: readonly string[]) => {
    setDrawWarnings((previous) =>
      previous.length === next.length && previous.every((warning, i) => warning === next[i])
        ? previous
        : next,
    );
  }, []);
  const [selectedItem, setSelectedItem] = useState<ItemRef | null>(null);
  // The inspection follows the shown screen, known only after the live loop's hook; the loop
  // samples through this stable forwarder.
  const sampleInspection = useRef<(state: LiveState) => void>(() => undefined);
  const onSample = useCallback((state: LiveState) => {
    sampleInspection.current(state);
  }, []);
  const {
    frame: live,
    shown: liveShown,
    layers,
    variables,
    choice,
  } = useLiveScreen(dashboardPackage, auto ? null : selected, gameState, testValuesAt, onSample);
  const autoShown = { fileName: main.fileName, screenIndex: choice?.screenIndex ?? 0 };
  const shown = liveShown ?? (auto ? autoShown : selected);
  const selectedFile = files.find((file) => file.fileName === shown.fileName);
  const selectedScreen = selectedFile?.dashboard.Screens?.[shown.screenIndex];
  const shownFileName = shown.fileName;
  const canvasView = useCanvasView(
    selectedFile?.dashboard,
    `${shownFileName}/${String(shown.screenIndex)}`,
    preview,
  );
  const loadedAssets = useMemo(() => {
    const { main: mainFile, widgets: widgetFiles } = dashboardPackage;
    const file = [mainFile, ...widgetFiles].find((each) => each.fileName === shownFileName);
    return file === undefined || fonts === null || images === null
      ? null
      : browserScreenAssets(dashboardPackage, file, fonts, images);
  }, [dashboardPackage, shownFileName, fonts, images]);
  const screenItems = selectedScreen?.Items ?? [];
  const selection =
    selectedItem !== null && sameScreen(selectedItem.screen, shown) ? selectedItem : null;
  const selectedPath = selection?.path ?? null;
  const inspection = useItemInspection(
    shown.fileName,
    shown.screenIndex,
    selectedPath,
    selectedPath === null ? undefined : itemAtPath(screenItems, selectedPath),
  );
  useEffect(() => {
    sampleInspection.current = inspection.sample;
  }, [inspection.sample]);
  const selectItem = (path: string) => {
    setSelectedItem({ screen: shown, path });
  };
  const widgetScreens = live?.widgets;
  const layerCopies = live?.layerCopies;
  const assets = useMemo(
    () =>
      loadedAssets === null ||
      widgetScreens === undefined ||
      layerCopies === undefined ||
      layers === null
        ? null
        : withLiveFrame(loadedAssets, { widgets: widgetScreens, layerCopies }, layers),
    [loadedAssets, widgetScreens, layerCopies, layers],
  );
  const layerProblems = useMemo(
    () => (layers === null ? [] : [...layers.below, ...layers.above].flatMap((l) => l.problems)),
    [layers],
  );
  const title = [main.metadata?.Title, main.dashboard.Metadata?.Title].find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate !== '',
  );
  const { BaseWidth, BaseHeight } = main.dashboard;
  const formulaProblems = [...(live?.problems ?? []), ...layerProblems];
  const screenProblems = choice?.problems ?? [];
  // Hidden rather than unmounted, so that leaving Preview finds everything as it was.
  const editing = { display: preview ? 'none' : 'contents' };

  return (
    <>
      <TopBar
        title={title ?? dashboardPackage.folderName}
        onOpenFile={onOpenFile}
        onOpenFolder={onOpenFolder}
        gameState={gameState}
        onGameStateChange={setGameState}
        auto={auto}
        onAutoChange={(on) => {
          if (!on) setSelected(shown);
          setAuto(on);
        }}
        preview={preview}
        onPreviewChange={setPreview}
        onExport={() => {
          downloadSimhubdash(dashboardPackage);
        }}
      />
      <Box style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={editing}>
          <SidePanel
            side="left"
            label="Screens and items"
            defaultWidth={260}
            minWidth={200}
            maxWidth={600}
            collapsed={leftCollapsed}
            onCollapsedChange={setLeftCollapsed}
          >
            <Box
              component="nav"
              aria-label="Screens"
              px="xs"
              pb="xs"
              mah="35%"
              style={{
                flexShrink: 0,
                overflow: 'auto',
                borderBottom: '1px solid var(--mantine-color-default-border)',
              }}
            >
              <Title order={2} fz="sm" mt="xs">
                Screens
              </Title>
              {files.map((file) => (
                <ScreenList
                  key={file.fileName}
                  file={file}
                  isMain={file === main}
                  shown={shown}
                  autoScreenIndex={file === main ? (choice?.screenIndex ?? null) : null}
                  onSelect={(screen) => {
                    setSelected(screen);
                    setAuto(false);
                  }}
                />
              ))}
            </Box>
            <Box
              component="section"
              aria-label="Item tree"
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
            >
              <Title
                order={2}
                fz="sm"
                m="xs"
                lineClamp={1}
                title={shown.fileName}
                style={{ flexShrink: 0 }}
              >
                Items on {screenLabel(selectedScreen?.Name, shown.screenIndex)}
              </Title>
              <Box px="xs" pb="xs" style={{ minHeight: 0, overflow: 'auto' }}>
                <ItemTree
                  key={`${shown.fileName}/${String(shown.screenIndex)}`}
                  items={screenItems}
                  label="Items"
                  selection={selection}
                  onSelect={selectItem}
                />
              </Box>
            </Box>
          </SidePanel>
        </div>

        <Box
          component="main"
          bg="dark.8"
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 320 }}
        >
          <section
            aria-label="Canvas"
            style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}
          >
            {fonts === null ? (
              <Text p="md">Loading fonts…</Text>
            ) : images === null ? (
              <Text p="md">Loading images…</Text>
            ) : (
              selectedFile !== undefined &&
              live !== null &&
              assets !== null && (
                <ScreenCanvas
                  dashboard={selectedFile.dashboard}
                  screen={live.screen}
                  assets={assets}
                  view={canvasView}
                  onWarnings={onDrawWarnings}
                />
              )
            )}
          </section>
          <div style={editing}>
            <StatusLine
              baseSize={`${String(BaseWidth ?? '?')} × ${String(BaseHeight ?? '?')}`}
              view={canvasView}
              problemCount={
                formulaProblems.length +
                screenProblems.length +
                drawWarnings.length +
                allWarnings.length
              }
            >
              <FormulaProblems
                problems={formulaProblems}
                itemPathOf={(problem) =>
                  layerProblems.includes(problem) ? null : problemItemPath(screenItems, problem)
                }
                onSelectItem={(path) => {
                  selectItem(path);
                  setTab('properties');
                  setRightCollapsed(false);
                }}
              />
              <ScreenProblems problems={screenProblems} />
              {drawWarnings.length > 0 && (
                <ProblemSection label="Drawing warnings" count={drawWarnings.length}>
                  <ul aria-label="Rendering warnings">
                    {drawWarnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </ProblemSection>
              )}
              <ProblemSection label="Warnings" count={allWarnings.length}>
                {allWarnings.length > 0 && (
                  <ul>
                    {allWarnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                )}
              </ProblemSection>
            </StatusLine>
          </div>
        </Box>

        <div style={editing}>
          <SidePanel
            side="right"
            label="Properties and test values"
            defaultWidth={380}
            minWidth={380}
            maxWidth={900}
            collapsed={rightCollapsed}
            onCollapsedChange={setRightCollapsed}
          >
            <Tabs value={tab} onChange={setTab} style={{ overflow: 'auto', minHeight: 0 }}>
              <Tabs.List pos="sticky" top={0} bg="var(--mantine-color-body)" style={{ zIndex: 2 }}>
                <Tabs.Tab value="properties">Properties</Tabs.Tab>
                <Tabs.Tab value="values">Test values</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="properties" p="sm">
                <InspectorTab
                  inspected={inspection.inspected}
                  shown={inspection.shown}
                  problems={live?.problems ?? []}
                />
              </Tabs.Panel>
              <Tabs.Panel value="values" p="sm">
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
                />
              </Tabs.Panel>
            </Tabs>
          </SidePanel>
        </div>
      </Box>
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
