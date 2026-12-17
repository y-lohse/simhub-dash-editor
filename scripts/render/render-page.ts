import { loadPickedFiles } from '../../src/app/load-dashboard';
import type { Screen } from '../../src/model/dashboard';
import { browserScreenAssets } from '../../src/renderer/browser-screen-assets';
import { drawScreen } from '../../src/renderer/draw-screen';
import { loadFonts } from '../../src/renderer/font-faces';
import { fontWarnings } from '../../src/renderer/font-resolution';
import { decodeImageBitmap, loadDashboardImages } from '../../src/renderer/images';
import type { RenderRequest, RenderResponse } from './protocol';

declare global {
  interface Window {
    renderRequest: () => Promise<RenderRequest>;
    renderResponse: (response: RenderResponse) => Promise<void>;
  }
}

function decode(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function selectScreens(screens: Screen[], wanted: string | null): number[] | string {
  const all = screens.map((_, index) => index);
  if (wanted === null) return all;
  const byName = all.filter((index) => screens[index]?.Name === wanted);
  if (byName.length > 0) return byName;
  if (/^\d+$/.test(wanted) && Number(wanted) < screens.length) return [Number(wanted)];
  const names = screens.map((screen, index) => `${String(index)}: ${screen.Name ?? '(unnamed)'}`);
  return `No screen "${wanted}". Screens: ${names.join(', ')}.`;
}

async function render(request: RenderRequest): Promise<RenderResponse> {
  const loaded = await loadPickedFiles(
    request.files.map(({ path, base64 }) => ({
      path,
      file: new File([decode(base64)], path.split('/').pop() ?? path),
    })),
  );
  if (!loaded.ok) return loaded;
  const { dashboardPackage } = loaded;
  const file =
    request.widget === null
      ? dashboardPackage.main
      : dashboardPackage.widgets.find((widget) => widget.fileName === request.widget);
  if (file === undefined) return { ok: false, error: `No widget "${request.widget ?? ''}".` };
  const { dashboard } = file;
  const screens = dashboard.Screens ?? [];
  const selected = selectScreens(screens, request.screen);
  if (typeof selected === 'string') return { ok: false, error: selected };
  const fonts = await loadFonts(dashboardPackage.fonts, document.fonts);
  const images = await loadDashboardImages(dashboardPackage, decodeImageBitmap);
  await document.fonts.ready;
  const assets = browserScreenAssets(dashboardPackage, file, fonts, images);
  return {
    ok: true,
    folderName: dashboardPackage.folderName,
    loadWarnings: [
      ...loaded.warnings,
      ...fonts.warnings,
      ...fontWarnings(dashboardPackage, fonts),
      ...[...images.values()].flatMap((loaded) => loaded.warnings),
    ],
    screens: selected.flatMap((index) => {
      const screen = screens[index];
      if (screen === undefined) return [];
      const canvas = document.createElement('canvas');
      const { warnings } = drawScreen(canvas, dashboard, screen, assets, 1);
      canvas.dataset['screenIndex'] = String(index);
      document.body.append(canvas);
      const pngBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
      return [{ index, name: screen.Name ?? '', pngBase64, warnings }];
    }),
  };
}

void window
  .renderRequest()
  .then(render)
  .catch((error: unknown): RenderResponse => ({ ok: false, error: String(error) }))
  .then((response) => window.renderResponse(response));
