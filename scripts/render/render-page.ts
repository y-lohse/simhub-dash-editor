import { loadPickedFiles } from '../../src/app/load-dashboard';
import { withLiveFrame } from '../../src/app/live-screen-assets';
import { testValuesFor } from '../../src/app/test-values';
import { computeDashboardFrame, type DashboardFrame } from '../../src/live/compute-frame';
import type { BindingProblem } from '../../src/live/compute-screen';
import type { VariableProblem } from '../../src/live/dashboard-variables';
import { createLiveState } from '../../src/live/live-state';
import type { ScreenProblem } from '../../src/live/screen-choice';
import type { DashboardPackage, Screen } from '../../src/model/dashboard';
import { findDashboardInputs, type InputUse } from '../../src/model/input-finder';

import { browserScreenAssets } from '../../src/renderer/browser-screen-assets';
import { drawScreen } from '../../src/renderer/draw-screen';
import { itemOutlines } from '../../src/renderer/item-outlines';
import { loadFonts } from '../../src/renderer/font-faces';
import { fontWarnings } from '../../src/renderer/font-resolution';
import { decodeImageBitmap, loadDashboardImages } from '../../src/renderer/images';
import { baseSize, type ScreenAssets } from '../../src/renderer/render-screen';
import type { LiveFrameRequest, RenderedScreen, RenderRequest, RenderResponse } from './protocol';
import { itemCrop, renderScreens } from './render-plan';

declare global {
  interface Window {
    renderRequest: () => Promise<RenderRequest>;
    renderResponse: (response: RenderResponse) => Promise<void>;
  }
}

type Assets = ScreenAssets<ImageBitmap | HTMLCanvasElement>;

/** A screen to draw, with the assets to draw it with. */
interface ScreenDrawing {
  index: number;
  screen: Screen;
  assets: Assets;
  problems: string[];
}

function decode(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function computeFrame(
  dashboardPackage: DashboardPackage,
  live: LiveFrameRequest,
  screenIndex: number | undefined,
  inputs: InputUse[],
): DashboardFrame {
  const setValues = new Map(Object.entries(live.setValues));
  const testValues = {
    ...testValuesFor(inputs, setValues, live.nowTicks),
    field: live.field.map((car) => ({ ...car, gameSpecificData: new Map() })),
  };
  const { main, widgets } = dashboardPackage;
  const time = { nowMs: live.nowMs, random: () => live.random };
  return computeDashboardFrame(
    main,
    widgets,
    live.gameState,
    screenIndex === undefined ? null : { file: main, screenIndex },
    testValues,
    time,
    createLiveState(),
  );
}

function bindingProblem({ file, screen, item, property, reason, widget, copy }: BindingProblem) {
  const path = [widget, file, screen, copy, item].filter((step) => step !== undefined);
  return `${path.join(' › ')} › ${property}: ${reason}`;
}

function variableProblem({ file, variable, reason, widget }: VariableProblem) {
  return `${widget === undefined ? '' : `${widget} › `}${file} › variable ${variable}: ${reason}`;
}

function screenProblem({ file, screen, property, reason }: ScreenProblem) {
  return `${file} › ${screen} › ${property}: ${reason}`;
}

/** Every problem of the frame: its bindings', its variables' and the screen choice's. */
function frameProblems({ choice, live, layers }: DashboardFrame): string[] {
  const layerScreens = [...layers.below, ...layers.above];
  return [
    ...(live?.problems ?? []).map(bindingProblem),
    ...layerScreens.flatMap((layer) => layer.problems.map(bindingProblem)),
    ...(live?.variables.problems ?? []).map(variableProblem),
    ...layerScreens.flatMap((layer) => layer.variables.problems.map(variableProblem)),
    ...choice.problems.map(screenProblem),
  ];
}

function liveDrawing(
  dashboardPackage: DashboardPackage,
  request: LiveFrameRequest,
  assets: Assets,
  screenIndex: number | undefined,
  inputs: InputUse[],
): ScreenDrawing | string {
  const frame = computeFrame(dashboardPackage, request, screenIndex, inputs);
  const { shown, live, layers } = frame;
  if (shown === null || live === null) return 'The dashboard shows no screen.';
  const problems = frameProblems(frame);
  return {
    index: shown.screenIndex,
    screen: live.screen,
    assets: withLiveFrame(assets, live, layers),
    problems,
  };
}

async function render(request: RenderRequest): Promise<RenderResponse> {
  const { live } = request;

  const loaded = await loadPickedFiles(
    request.files.map(({ path, base64 }) => ({
      path,
      file: new File([decode(base64)], path.split('/').pop() ?? path),
    })),
  );
  if (!loaded.ok) return loaded;
  const { dashboardPackage } = loaded;
  const { inputs } = findDashboardInputs(dashboardPackage);
  const file =
    request.widget === null
      ? dashboardPackage.main
      : dashboardPackage.widgets.find((widget) => widget.fileName === request.widget);
  if (file === undefined) return { ok: false, error: `No widget "${request.widget ?? ''}".` };
  const { dashboard } = file;
  const screens = dashboard.Screens ?? [];
  const selected = renderScreens(screens, request);
  if (typeof selected === 'string') return { ok: false, error: selected };
  const fonts = await loadFonts(dashboardPackage.fonts, document.fonts);
  const images = await loadDashboardImages(dashboardPackage, decodeImageBitmap);
  await document.fonts.ready;
  const assets = browserScreenAssets(dashboardPackage, file, fonts, images);
  const drawings: ScreenDrawing[] = [];
  if (live === null) {
    for (const index of selected ?? []) {
      const screen = screens[index];
      if (screen !== undefined) drawings.push({ index, screen, assets, problems: [] });
    }
  } else {
    const drawing = liveDrawing(dashboardPackage, live, assets, selected?.[0], inputs);
    if (typeof drawing === 'string') return { ok: false, error: drawing };
    drawings.push(drawing);
  }
  const rendered: RenderedScreen[] = [];
  for (const { index, screen, assets, problems } of drawings) {
    let part;
    if (request.item !== undefined) {
      const base = baseSize(dashboard);
      if (base === null)
        return { ok: false, error: 'Cannot crop without valid BaseWidth and BaseHeight.' };
      part = itemCrop(base, screen, itemOutlines(base, screen, assets), request.item);
      if (typeof part === 'string') return { ok: false, error: part };
    }
    const canvas = document.createElement('canvas');
    const { warnings } = drawScreen(canvas, dashboard, screen, assets, 1, part);
    canvas.dataset['screenIndex'] = String(index);
    document.body.append(canvas);
    const pngBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    rendered.push({ index, name: screen.Name ?? '', pngBase64, warnings, problems });
  }
  return {
    ok: true,
    inputs: inputs.map((input) => input.name),
    folderName: dashboardPackage.folderName,
    loadWarnings: [
      ...loaded.warnings,
      ...fonts.warnings,
      ...fontWarnings(dashboardPackage, fonts),
      ...[...images.values()].flatMap((loaded) => loaded.warnings),
    ],
    screens: rendered,
  };
}

void window
  .renderRequest()
  .then(render)
  .catch((error: unknown): RenderResponse => ({ ok: false, error: String(error) }))
  .then((response) => window.renderResponse(response));
