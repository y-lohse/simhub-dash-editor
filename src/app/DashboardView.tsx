import { Box, Button, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { screenKey } from '../live/item-inspection';
import type { LiveState } from '../live/live-state';
import { containerOf, SCREEN } from '../model/containers';
import { ITEM_ID, type DashboardPackage, type DashboardVariable } from '../model/dashboard';
import { renameItem, renameScreen } from '../model/edit-dashboard';
import { parseColor } from '../model/color';
import { fileIdentity } from '../model/file-identity';
import { screenIdentity } from '../model/screen-identity';
import { findDashboardInputs, readableVariables } from '../model/input-finder';
import { widgetRolesApply } from '../model/screen-settings';
import { setItemLocks } from '../model/item-lock';
import { fontWarnings } from '../renderer/font-resolution';
import { browserScreenAssets } from '../renderer/browser-screen-assets';
import { outlinesAndExtents } from '../renderer/item-outlines';
import { baseSize } from '../renderer/render-screen';
import { AddBar } from './AddBar';
import { ArrangeButtons } from './ArrangeButtons';
import { ContainerButtons } from './ContainerButtons';
import { DashboardSettingsPanel } from './DashboardSettingsPanel';
import { DeleteWidgetDialog } from './DeleteWidgetDialog';
import { FontFilesContext, FontsContext } from './font-context';
import { ImagesContext } from './images-context';
import { ImagesTab } from './ImagesTab';
import { FormulaProblems } from './FormulaProblems';
import { GridGuidesDialog } from './GridGuidesDialog';
import { SelectedFormula } from './SelectedFormula';
import { SelectedVariableFormula } from './SelectedVariableFormula';
import type { Gesture, History } from './history';
import { ItemMenu } from './ItemMenu';
import { ItemNotice } from './ItemNotice';
import { ItemTree } from './ItemTree';
import { LeftPanel } from './LeftPanel';
import { withLiveFrame } from './live-screen-assets';
import type { Guides } from './guides';
import { NewDashboardDialog } from './NewDashboardDialog';
import type { Edit, GuideEdit } from './open-document';
import { gameScreen, livePick, pinnedPick } from './opened-widgets';
import type { CanvasMode } from './ModeControl';
import { itemProblems, problemItemPath } from './problem-item';
import { ScreenCanvas } from './ScreenCanvas';
import { ScreenList, screenLabel } from './ScreenList';
import { ScreenProblems } from './ScreenProblems';
import { ScreenSettingsSection } from './ScreenSettingsSection';
import { SelectedScreenFormula } from './SelectedScreenFormula';
import { PropertyPanel } from './PropertyPanel';
import type { SaveStatus } from './saver';
import { ProblemSection, StatusLine } from './StatusLine';
import { TopBar } from './TopBar';
import { useArrange } from './use-arrange';
import { useBusy } from './use-busy';
import { useFollowGame } from './use-follow-game';
import { WidgetFilesContext } from './widget-context';
import { holdScreen, placeIn, sameScreen, type HeldScreen, type ScreenRef } from './shown-screen';
import { hardwareFields, hardwareTestValues } from './hardware-values';
import { SidePanel } from './SidePanel';
import { localDateTicks } from './temporal-text';
import type { TestState } from './test-state';
import { testValuesFor } from './test-values';
import { TestValuesPanel } from './TestValuesPanel';
import { TurnIntoWidgetDialog } from './TurnIntoWidgetDialog';
import { useAddItem } from './use-add-item';
import { useCanvasView } from './use-canvas-view';
import { useDashboardFonts, useDashboardImages, useImagesSource } from './use-dashboard-resources';
import type { TakeMoment } from './use-export';
import { useFormulaSession } from './use-formula-session';
import { useHistoryKeys } from './use-history-keys';
import { useGuides } from './use-guides';
import { useImageDrop } from './use-image-drop';
import { useInspectedItems } from './use-inspected-items';
import { useItemActions, type SelectionMemory } from './use-item-actions';
import { useItemInspection } from './use-item-inspection';
import { useItemMove } from './use-item-move';
import { useItemResize } from './use-item-resize';
import { useItemRotate } from './use-item-rotate';
import { useItemSelection } from './use-item-selection';
import { useLockKeys } from './use-lock-keys';
import { useProblemJump } from './use-problem-jump';
import { useLiveScreen } from './use-live-screen';
import { useReceivedValues } from './use-received-values';
import { useRedrawFirst } from './use-redraw-first';
import { useScreenActions } from './use-screen-actions';
import { useScreenPick } from './use-screen-pick';
import { useScreenSettings } from './use-screen-settings';
import { useSnapSetting } from './use-snap-setting';
import { useTextEdit } from './use-text-edit';
import { useTool } from './use-tool';
import { useVariables } from './use-variables';
import { useWidgetActions } from './use-widget-actions';
import { useWidgetBack } from './use-widget-back';
import { WidgetHeading } from './WidgetHeading';
import { VariableList } from './VariableList';
import { VariableSettingsPanel } from './VariableSettingsPanel';
import { WidgetPath } from './WidgetPath';
import { writtenScreen } from './written-screen';

const NO_VARIABLES: readonly DashboardVariable[] = [];

interface Props {
  dashboardPackage: DashboardPackage;
  warnings: readonly string[];
  testState: TestState;
  onTestStateChange: (change: Partial<TestState>) => void;
  saveStatus: SaveStatus;
  onExport: () => void;
  /** Given the way to take a moment of the dashboard, for its pictures. */
  takeMomentRef: RefObject<TakeMoment | null>;
  /** Each change of one gesture passes that gesture's symbol. */
  onEdit: (edit: Edit, gesture?: Gesture) => void;
  guides: Guides;
  /** Must be stable. */
  onEditGuides: (edit: GuideEdit, gesture?: Gesture) => void;
  onHistory: (change: (history: History) => History) => void;
  onNew: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
}

/**
 * The editor of the open dashboard: top bar, screens and items, canvas, properties and test values.
 * All its state, like the test state passed in, belongs to that dashboard: mount another one for
 * another dashboard, not for an edit.
 */
export function DashboardView({
  dashboardPackage,
  warnings,
  testState,
  onTestStateChange,
  saveStatus,
  onExport,
  takeMomentRef,
  onEdit,
  guides,
  onEditGuides,
  onHistory,
  onNew,
  onOpenFile,
  onOpenFolder,
}: Props) {
  const { main, widgets } = dashboardPackage;
  const files = [main, ...widgets];
  const screenPick = useScreenPick(dashboardPackage);
  const { pick } = screenPick;
  const { held: selected, above } = pick;
  const { setValues, field, setHardware, gameState } = testState;
  const fonts = useDashboardFonts(dashboardPackage.fonts);
  const images = useDashboardImages(dashboardPackage);
  const imagesSource = useImagesSource(dashboardPackage);
  const allWarnings = [
    ...warnings,
    ...(fonts === null ? [] : [...fonts.warnings, ...fontWarnings(dashboardPackage, fonts)]),
    ...(images === null ? [] : [...images.values()].flatMap((loaded) => loaded.warnings)),
  ];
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
  const [mode, setMode] = useState<CanvasMode>('live');
  // Preview is always live.
  const drawsStatic = mode === 'static' && !preview;
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [drawWarnings, setDrawWarnings] = useState<readonly string[]>([]);
  // Every draw reports, up to 60 times a second: React takes setting a state that often from an
  // effect for an endless loop, even to the same value.
  const reportedWarnings = useRef<readonly string[]>([]);
  const onDrawWarnings = useCallback((next: readonly string[]) => {
    const previous = reportedWarnings.current;
    if (previous.length === next.length && previous.every((warning, i) => warning === next[i])) {
      return;
    }
    reportedWarnings.current = next;
    setDrawWarnings(next);
  }, []);
  // The inspection follows the shown screen, known only after the live loop's hook; the loop
  // samples through this stable forwarder.
  const sampleInspection = useRef<(state: LiveState) => void>(() => undefined);
  const onSample = useCallback((state: LiveState) => {
    sampleInspection.current(state);
  }, []);
  // The screen on the canvas, for handlers that must keep it; known only further down.
  const onCanvas = useRef<() => void>(() => undefined);
  const holdShown = useCallback(() => {
    onCanvas.current();
  }, []);
  const busy = useBusy(holdShown);
  const [began, setBegan] = useState<HeldScreen | null>(null);
  // Static mode holds the screen that was shown when it was entered, a drag or typing the one
  // shown when it began.
  const computedPick = useMemo(
    () =>
      drawsStatic || busy === null || began === null
        ? livePick(dashboardPackage, pick, drawsStatic)
        : livePick(dashboardPackage, pinnedPick(dashboardPackage, pick, began), true),
    [dashboardPackage, pick, drawsStatic, busy, began],
  );
  const {
    frame: live,
    shown: liveShown,
    source,
    layers,
    variableProblems,
    choice,
    opened,
    takeMoment,
    redraw,
  } = useLiveScreen(dashboardPackage, computedPick, gameState, testValuesAt, onSample);
  useRedrawFirst(source !== null && source !== dashboardPackage, redraw);
  useImperativeHandle(takeMomentRef, () => takeMoment, [takeMoment]);
  const autoShown = { fileName: main.fileName, screenIndex: choice?.screenIndex ?? 0 };
  // The frame may be of an earlier version, with the screen at another place.
  // Memoised, which also lets the compiler keep the memos below.
  const liveNow = useMemo(
    () =>
      liveShown === null || source === null ? null : placeIn(dashboardPackage, source, liveShown),
    [dashboardPackage, source, liveShown],
  );
  const shown = drawsStatic
    ? selected
    : (liveNow ?? (computedPick === null ? autoShown : selected));
  const { fileName: drawnFileName, screenIndex: drawnIndex } = useMemo(
    () => (source === null ? null : placeIn(source, dashboardPackage, shown)) ?? shown,
    [dashboardPackage, source, shown],
  );
  useEffect(() => {
    onCanvas.current = () => {
      setBegan(holdScreen(dashboardPackage, shown));
    };
  });
  const game = useMemo(
    () => (source === null ? null : gameScreen(source, pick, choice?.screenIndex ?? null, opened)),
    [source, pick, choice, opened],
  );
  useFollowGame(game, source, mode === 'static' && !preview ? 'static' : busy, screenPick.follow);
  const selectedFile = files.find((file) => file.fileName === shown.fileName);
  const selectedScreen = selectedFile?.dashboard.Screens?.[shown.screenIndex];
  const shownFileName = shown.fileName;
  const shownIdentity = screenIdentity(selectedScreen, shown.screenIndex);
  // What is drawn all comes from the version of the dashboard the live frame was computed from.
  const drawnFile = useMemo(
    () =>
      source === null
        ? undefined
        : [source.main, ...source.widgets].find((file) => file.fileName === drawnFileName),
    [source, drawnFileName],
  );
  const canvasView = useCanvasView(
    drawnFile?.dashboard,
    screenKey(shownFileName, shownIdentity),
    above.map(({ held }) => screenKey(held.fileName, held.identity)),
    preview,
  );
  const loadedAssets = useMemo(
    () =>
      source === null || drawnFile === undefined || fonts === null || images === null
        ? null
        : browserScreenAssets(source, drawnFile, fonts, images),
    [source, drawnFile, fonts, images],
  );
  const screenItems = selectedScreen?.Items ?? [];
  // Before the other hooks that read keys (see `useGuides` and `useTool`).
  const guideControl = useGuides(guides, shownIdentity, canvasView, onEditGuides);
  const tool = useTool(preview);
  const [selectionMemory] = useState<SelectionMemory>(() => new WeakMap());
  const itemMove = useItemMove(dashboardPackage, shown, !drawsStatic, onEdit, selectionMemory);
  const itemResize = useItemResize(dashboardPackage, shown, !drawsStatic, onEdit);
  const itemRotate = useItemRotate(dashboardPackage, shown, !drawsStatic, onEdit);
  const [snapping, setSnapping] = useSnapSetting();
  const widgetActions = useWidgetActions({
    dashboardPackage,
    shown,
    pick: screenPick,
    onEdit,
    onEditGuides,
  });
  const asksAboutWidget = widgetActions.creating || widgetActions.deleting !== null;
  // After `useItemMove`, `useItemResize` and `useItemRotate`, which keep the keys from these while
  // dragging.
  useHistoryKeys(preview || asksAboutWidget, onHistory);
  const itemSelection = useItemSelection(dashboardPackage, shown, screenItems, preview);
  const selectedPaths = itemSelection.selection?.paths ?? [];
  const lockItems = (paths: readonly string[], locked: boolean) => {
    onEdit((current) => setItemLocks(current, shown.fileName, shown.screenIndex, paths, locked));
  };
  useLockKeys(preview, screenItems, selectedPaths, lockItems);
  const selectedPath = selectedPaths.length === 1 ? (selectedPaths[0] ?? null) : null;
  const inspection = useItemInspection(
    shown.fileName,
    shown.screenIndex,
    shownIdentity,
    selectedPath,
    screenItems,
  );
  const severalItems = useInspectedItems(
    shown.fileName,
    shown.screenIndex,
    shownIdentity,
    itemSelection.selection,
    screenItems,
  );
  const { select: selectItems } = itemSelection;
  const clearItems = useCallback(() => {
    selectItems([]);
  }, [selectItems]);
  const showProperties = useCallback(() => {
    setTab('properties');
    setRightCollapsed(false);
  }, [setTab, setRightCollapsed]);
  // Settings choose screens: the canvas must not leave the screen as they are edited.
  const { stay } = screenPick;
  const stayShown = useRef<() => void>(() => undefined);
  useEffect(() => {
    stayShown.current = () => {
      if (!drawsStatic) stay(dashboardPackage, shown);
    };
  });
  const editScreenSettings = useCallback<typeof onEdit>(
    (edit, gesture) => {
      stayShown.current();
      onEdit(edit, gesture);
    },
    [onEdit],
  );
  const screenSettings = useScreenSettings({
    dashboardPackage,
    shownFileName,
    itemPicks: itemSelection.picks,
    preview,
    onEdit: editScreenSettings,
  });
  const { close: closeScreenSettings, sample: sampleScreen } = screenSettings;
  const showVariable = useCallback(() => {
    closeScreenSettings();
    showProperties();
  }, [closeScreenSettings, showProperties]);
  const rolesApply = useMemo(
    () =>
      new Set(
        [dashboardPackage.main, ...dashboardPackage.widgets]
          .map((file) => file.fileName)
          .filter(
            (name) =>
              name === dashboardPackage.main.fileName || widgetRolesApply(dashboardPackage, name),
          ),
      ),
    [dashboardPackage],
  );
  const dashboardVariables = useVariables({
    dashboardPackage,
    file: selectedFile,
    problems: variableProblems,
    // The screen's settings take the variable's place too.
    itemsSelected: selectedPaths.length > 0 || screenSettings.inspected !== null,
    preview,
    clearItems,
    onSelected: showVariable,
    onEdit,
  });
  const { sample: sampleVariables, selected: selectedVariable } = dashboardVariables;
  const { sample: sampleItem } = inspection;
  const { received, sample: sampleReceived } = useReceivedValues(inspection.inspected, widgets);
  useEffect(() => {
    sampleInspection.current = (state) => {
      sampleItem(state);
      sampleVariables(state);
      sampleReceived(state);
      sampleScreen(state);
    };
  }, [sampleItem, sampleVariables, sampleReceived, sampleScreen]);
  const formula = useFormulaSession(inspection.inspected, onEdit);
  const jumpToProblem = useProblemJump(selectedPath, inspection.inspected, formula);
  const variableNames = useMemo(
    () => readableVariables(dashboardPackage, shownFileName),
    [dashboardPackage, shownFileName],
  );
  const textEdit = useTextEdit({
    screen: shown,
    items: screenItems,
    selected: selectedPaths,
    preview,
    live: !drawsStatic,
    onEdit,
    onOpenFormula: () => {
      formula.open('Text');
      setTab('properties');
      setRightCollapsed(false);
    },
  });
  const adding = useAddItem({
    dashboardPackage,
    screen: shown,
    selection: itemSelection,
    textEdit,
    inspectedId: inspection.inspected?.item[ITEM_ID],
    onEdit,
    onPlaced: showProperties,
  });
  const showScreen = (screen: ScreenRef) => {
    screenPick.show(screen, shown);
  };
  // A frame later than the pick when it is live.
  const showsPick =
    drawsStatic ||
    (shown.fileName === selected.fileName &&
      (opened?.key ?? null) === (computedPick?.opened.length ? computedPick.key : null));
  const goBack = useWidgetBack({
    screenPick,
    shows: { choice: choice?.screenIndex ?? null, pages: opened?.pages ?? [] },
    select: selectItems,
    escGoesBack:
      showsPick &&
      !preview &&
      selectedPaths.length === 0 &&
      selectedVariable === null &&
      screenSettings.inspected === null,
  });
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
  const written = useMemo(
    () =>
      !drawsStatic || source === null || drawnFile === undefined || loadedAssets === null
        ? null
        : writtenScreen(source.main, drawnFile, drawnIndex, loadedAssets),
    [drawsStatic, source, drawnFile, drawnIndex, loadedAssets],
  );
  const liveDrawing = live === null || assets === null ? null : { screen: live.screen, assets };
  const drawing = drawsStatic ? written : liveDrawing;
  const layerProblems = useMemo(
    () => (layers === null ? [] : [...layers.below, ...layers.above].flatMap((l) => l.problems)),
    [layers],
  );
  const title = [main.metadata?.Title, main.dashboard.Metadata?.Title].find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate !== '',
  );
  const { BaseWidth, BaseHeight } = (selectedFile ?? main).dashboard;
  const formulaProblems = [...(live?.problems ?? []), ...layerProblems];
  const screenProblems = choice?.problems ?? [];
  // The items dragged in the list, on the screen they were dragged from.
  const [listDrag, setListDrag] = useState<{
    screenKey: string;
    paths: readonly string[];
  } | null>(null);
  // Its row is gone with its screen, and would not say that the drag ended.
  if (listDrag !== null && listDrag.screenKey !== itemSelection.screenKey) setListDrag(null);
  const dragged = listDrag?.paths ?? null;
  const itemActions = useItemActions({
    dashboardPackage,
    items: screenItems,
    drawn: () => {
      const base = drawnFile === undefined ? null : baseSize(drawnFile.dashboard);
      return {
        screen: { fileName: shown.fileName, screenIndex: shown.screenIndex },
        items: screenItems,
        base: base ?? { width: 0, height: 0 },
        current: source === dashboardPackage && drawing !== null,
        ...(base === null || drawing === null
          ? { outlines: [], extents: new Map() }
          : outlinesAndExtents(base, drawing.screen, drawing.assets)),
      };
    },
    selection: itemSelection,
    preview,
    dragging: itemMove.dragging || itemResize.dragging || itemRotate.dragging || dragged !== null,
    onEdit,
    memory: selectionMemory,
  });
  const arranging = useArrange({
    dashboardPackage,
    screen: shown,
    items: screenItems,
    drawing,
    base: drawnFile === undefined ? null : baseSize(drawnFile.dashboard),
    current: source === dashboardPackage,
    paths: selectedPaths,
    live: !drawsStatic,
    preview,
    dragging: dragged !== null,
    onEdit,
  });
  const { nameProblem: widgetNameProblem, rename: renameWidget } = widgetActions;
  const widgetNaming = useMemo(
    () =>
      shownFileName === main.fileName
        ? null
        : {
            nameProblem: (name: string) => widgetNameProblem(name, shownFileName),
            onRename: (name: string) => {
              renameWidget(shownFileName, name);
            },
          },
    [main.fileName, shownFileName, widgetNameProblem, renameWidget],
  );
  const screenActions = useScreenActions({
    dashboardPackage,
    shown,
    pick: screenPick,
    onEdit,
    onEditGuides,
  });
  const [openMenu, setOpenMenu] = useState<'list' | 'canvas' | null>(null);
  const menuOf = (where: 'list' | 'canvas') => ({
    entries: itemActions.entries,
    hint: itemActions.hint,
    opened: openMenu === where,
    onOpenChange: (opened: boolean) => {
      setOpenMenu((previous) => (opened ? where : previous === where ? null : previous));
    },
    disabled: preview,
  });
  const imageDrop = useImageDrop({
    dashboardPackage,
    screen: shown,
    items: screenItems,
    selected: selectedPaths,
    drawing,
    base: drawnFile === undefined ? null : baseSize(drawnFile.dashboard),
    placement: canvasView.placement,
    preview,
    select: itemSelection.select,
    onEdit,
    onPlaced: showProperties,
  });
  const itemDrop = (screen: ScreenRef) => {
    if (dragged === null) return null;
    // Items already directly on their screen are where dropping on it would put them.
    const own = sameScreen(screen, shown);
    if (own && dragged.every((path) => containerOf(path) === SCREEN)) return null;
    const file = files.find((candidate) => candidate.fileName === screen.fileName);
    const index = file?.dashboard.Screens?.[screen.screenIndex]?.Items?.length ?? 0;
    return () => {
      setListDrag(null);
      itemActions.move(dragged, { ...screen, container: SCREEN, index });
    };
  };
  // Hidden rather than unmounted, so that leaving Preview finds everything as it was.
  const editing = { display: preview ? 'none' : 'contents' };

  return (
    <>
      <TopBar
        title={title ?? dashboardPackage.folderName}
        onNew={onNew}
        onOpenFile={onOpenFile}
        onOpenFolder={onOpenFolder}
        mode={mode}
        onModeChange={(next) => {
          if (next === 'static') screenPick.hold(shown);
          setMode(next);
        }}
        gameState={gameState}
        onGameStateChange={(next) => {
          onTestStateChange({ gameState: next });
        }}
        onGameStatePick={screenPick.follow}
        preview={preview}
        onPreviewChange={setPreview}
        onExport={onExport}
        saveStatus={saveStatus}
      />
      <NewDashboardDialog
        opened={widgetActions.creating}
        title="New widget"
        nameProblemOf={(name) => widgetActions.nameProblem(name, null)}
        onCancel={widgetActions.cancel}
        onCreate={(values) => {
          closeScreenSettings();
          widgetActions.create(values);
        }}
      />
      <TurnIntoWidgetDialog {...itemActions.intoWidget} />
      <GridGuidesDialog
        grid={guideControl.grid}
        size={selectedFile === undefined ? null : baseSize(selectedFile.dashboard)}
      />
      <DeleteWidgetDialog
        asking={widgetActions.deleting}
        onCancel={widgetActions.cancel}
        onDelete={widgetActions.confirmDelete}
      />
      <Box style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={editing}>
          <LeftPanel
            collapsed={leftCollapsed}
            onCollapsedChange={setLeftCollapsed}
            images={<ImagesTab dashboardPackage={dashboardPackage} onEdit={onEdit} />}
            variables={
              <VariableList
                fileName={dashboardVariables.fileName}
                rows={dashboardVariables.rows}
                selected={selectedVariable?.identity ?? null}
                onAdd={dashboardVariables.actions.add}
                onSelect={dashboardVariables.actions.select}
                onRename={dashboardVariables.actions.startRename}
                onDelete={dashboardVariables.actions.remove}
                onMove={dashboardVariables.actions.move}
              />
            }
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
              <Group justify="space-between" wrap="nowrap" gap="xs" mt="xs">
                <Title order={2} fz="sm">
                  Screens
                </Title>
                <Button size="compact-xs" variant="subtle" onClick={widgetActions.askNew}>
                  New widget…
                </Button>
              </Group>
              {files.map((file) => (
                <ScreenList
                  key={fileIdentity(file)}
                  file={file}
                  heading={
                    file === main ? null : (
                      <WidgetHeading
                        fileName={file.fileName}
                        onOpen={() => {
                          // The widget's own settings, not those of the screen before.
                          closeScreenSettings();
                          widgetActions.open(file.fileName);
                        }}
                        nameProblem={(name) => widgetActions.nameProblem(name, file.fileName)}
                        onRename={(name) => {
                          widgetActions.rename(file.fileName, name);
                        }}
                        onDuplicate={() => {
                          closeScreenSettings();
                          widgetActions.duplicate(file.fileName);
                        }}
                        onDelete={() => {
                          widgetActions.remove(file.fileName);
                        }}
                      />
                    )
                  }
                  shown={shown}
                  roles={rolesApply.has(file.fileName)}
                  onSelect={(screen) => {
                    showScreen(screen);
                    screenSettings.open(screen);
                  }}
                  itemDrop={itemDrop}
                  onAdd={() => {
                    screenActions.add(file.fileName);
                  }}
                  onDuplicate={(screenIndex) => {
                    screenActions.duplicate({ fileName: file.fileName, screenIndex });
                  }}
                  onDelete={(screenIndex) => {
                    screenActions.remove({ fileName: file.fileName, screenIndex });
                  }}
                  onMove={(screenIndex, to) => {
                    screenActions.move({ fileName: file.fileName, screenIndex }, to);
                  }}
                  onRename={(screenIndex, name) => {
                    onEdit((current) => renameScreen(current, file.fileName, screenIndex, name));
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
              <ContainerButtons onWrap={itemActions.wrap} />
              <ItemMenu {...menuOf('list')}>
                <Box px="xs" pb="xs" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                  <ItemTree
                    key={screenKey(shown.fileName, shownIdentity)}
                    items={screenItems}
                    label="Items"
                    selection={itemSelection.selection}
                    onSelect={itemSelection.select}
                    onLock={lockItems}
                    dragged={dragged}
                    onDrag={(paths) => {
                      setListDrag(
                        paths === null ? null : { screenKey: itemSelection.screenKey, paths },
                      );
                    }}
                    onMove={(paths, container, index) => {
                      const { fileName, screenIndex } = shown;
                      itemActions.move(paths, { fileName, screenIndex, container, index });
                    }}
                    onRename={(path, name) => {
                      onEdit((current) =>
                        renameItem(current, shown.fileName, shown.screenIndex, path, name),
                      );
                    }}
                  />
                </Box>
              </ItemMenu>
            </Box>
          </LeftPanel>
        </div>

        <Box
          component="main"
          bg="dark.8"
          style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 320, minHeight: 0 }}
        >
          {above.length > 0 && (
            <div style={editing}>
              <WidgetPath
                dashboardPackage={dashboardPackage}
                title={title ?? dashboardPackage.folderName}
                pick={pick}
                hidden={opened?.hidden ?? false}
                onBack={goBack}
              />
            </div>
          )}
          <ItemMenu {...menuOf('canvas')}>
            <section
              aria-label="Canvas"
              onDrop={imageDrop.onDrop}
              onPointerDown={({ target }) => {
                // A notice is dismissed without leaving the screen's settings.
                if (target instanceof Element && target.closest('[role="alert"]') === null) {
                  closeScreenSettings();
                }
              }}
              style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}
            >
              {fonts === null ? (
                <Text p="md">Loading fonts…</Text>
              ) : images === null ? (
                <Text p="md">Loading images…</Text>
              ) : (
                drawnFile !== undefined &&
                drawing !== null && (
                  <ScreenCanvas
                    dashboard={drawnFile.dashboard}
                    screen={drawing.screen}
                    assets={drawing.assets}
                    view={canvasView}
                    selection={itemSelection}
                    move={itemMove}
                    resize={itemResize}
                    rotate={itemRotate}
                    textEdit={textEdit}
                    tool={tool}
                    guides={guideControl}
                    onPlace={adding.place}
                    live={!drawsStatic}
                    snapping={snapping}
                    onOpenWidget={(item, screenIndex) => {
                      screenPick.open(item, screenIndex, shown);
                    }}
                    onWarnings={onDrawWarnings}
                  />
                )
              )}
              <Stack
                pos="absolute"
                top={8}
                bottom={8}
                left={8}
                right={8}
                gap={8}
                justify="flex-end"
                style={{ pointerEvents: 'none' }}
              >
                <ItemNotice
                  text={
                    screenSettings.notice ??
                    dashboardVariables.notice ??
                    screenActions.notice ??
                    itemActions.notice
                  }
                  onClose={
                    screenSettings.notice !== null
                      ? screenSettings.dismiss
                      : dashboardVariables.notice !== null
                        ? dashboardVariables.dismiss
                        : screenActions.notice !== null
                          ? screenActions.dismiss
                          : itemActions.dismiss
                  }
                />
                <ItemNotice text={adding.notice} onClose={adding.dismiss} />
                <ItemNotice text={widgetActions.notice} onClose={widgetActions.dismiss} />
                <ItemNotice text={imageDrop.notice} onClose={imageDrop.dismiss} />
                {!preview && <AddBar picked={tool.picked} onPick={tool.pick} />}
              </Stack>
            </section>
          </ItemMenu>
          <div style={editing}>
            {screenSettings.inspected === null && inspection.inspected !== null && (
              <SelectedFormula
                inspected={inspection.inspected}
                shown={inspection.shown}
                session={formula}
                variables={selectedFile?.dashboard.Variables?.DashboardVariables ?? NO_VARIABLES}
                variableNames={variableNames}
                dashboardInputs={inputs}
                problems={itemProblems(formulaProblems, inspection.inspected.item)
                  .filter((problem) => problem.property === formula.property)
                  .map((problem) => problem.reason)
                  .join('\n')}
                values={setValues}
                onTestStateChange={onTestStateChange}
              />
            )}
            {screenSettings.inspected !== null && (
              <SelectedScreenFormula
                dashboardPackage={dashboardPackage}
                inspected={screenSettings.inspected}
                actions={screenSettings.actions}
                dashboardInputs={inputs}
                values={setValues}
                onTestStateChange={onTestStateChange}
              />
            )}
            {selectedVariable?.formulaOpen === true && (
              <SelectedVariableFormula
                selected={selectedVariable}
                actions={dashboardVariables.actions}
                dashboardInputs={inputs}
                variableNames={variableNames}
                values={setValues}
                onTestStateChange={onTestStateChange}
              />
            )}
            <StatusLine
              baseSize={`${String(BaseWidth ?? '?')} × ${String(BaseHeight ?? '?')}`}
              view={canvasView}
              position={itemMove.position ?? itemResize.size}
              snapping={snapping}
              onSnappingChange={setSnapping}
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
                onSelect={(path, { property, position }) => {
                  itemSelection.select([path]);
                  jumpToProblem({ path, property, position });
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
                {screenSettings.inspected === null && arranging.refusals !== null && (
                  <ArrangeButtons refusals={arranging.refusals} onArrange={arranging.run} />
                )}
                {selectedVariable !== null && (
                  <VariableSettingsPanel
                    selected={selectedVariable}
                    widget={selectedVariable.fileName !== main.fileName}
                    actions={dashboardVariables.actions}
                  />
                )}
                <ImagesContext value={imagesSource}>
                  <ScreenSettingsSection
                    dashboardPackage={dashboardPackage}
                    settings={screenSettings}
                    shown={shown}
                    nothingSelected={selectedPaths.length === 0 && selectedVariable === null}
                    rolesApply={rolesApply}
                    rolesIgnoredHere={above.length > 0 && opened?.roles === false}
                  />
                </ImagesContext>
                {selectedPaths.length === 0 &&
                  selectedVariable === null &&
                  screenSettings.inspected === null &&
                  selectedFile !== undefined && (
                    <DashboardSettingsPanel
                      key={fileIdentity(selectedFile)}
                      file={selectedFile}
                      widget={widgetNaming}
                      covered={
                        (parseColor(selectedScreen?.BackgroundColor ?? '')?.a ?? 0) > 0 ||
                        !['', 'None'].includes(selectedScreen?.Background ?? '')
                      }
                      onEdit={onEdit}
                    />
                  )}
                {screenSettings.inspected === null && (
                  <ImagesContext value={imagesSource}>
                    <FontsContext value={fonts}>
                      <FontFilesContext value={dashboardPackage.fonts}>
                        <WidgetFilesContext value={widgets}>
                          <PropertyPanel
                            several={severalItems}
                            inspected={inspection.inspected}
                            shown={inspection.shown}
                            received={received}
                            problems={live?.problems ?? []}
                            live={!drawsStatic}
                            onEdit={onEdit}
                            openFormula={formula.property}
                            onOpenFormula={formula.open}
                          />
                        </WidgetFilesContext>
                      </FontFilesContext>
                    </FontsContext>
                  </ImagesContext>
                )}
              </Tabs.Panel>
              <Tabs.Panel value="values" p="sm">
                <TestValuesPanel
                  inputs={inputs}
                  values={setValues}
                  onChange={(values) => {
                    onTestStateChange({ setValues: values });
                  }}
                  hardware={hardwareList}
                  hardwareValues={setHardware}
                  onHardwareChange={(values) => {
                    onTestStateChange({ setHardware: values });
                  }}
                  field={field}
                  onFieldChange={(cars) => {
                    onTestStateChange({ field: cars });
                  }}
                />
              </Tabs.Panel>
            </Tabs>
          </SidePanel>
        </div>
      </Box>
    </>
  );
}
