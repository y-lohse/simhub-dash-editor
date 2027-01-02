// Where the items of a screen are as the files write them, for changes made without a canvas.
import type { Refusal } from '../model/change-data';
import type { DashboardFile, DashboardPackage } from '../model/dashboard';
import { bytesOf } from '../model/edit-images';
import type { Size } from '../model/geometry';
import { readImageFile } from '../model/image-file';
import type { LoadedImage } from '../renderer/images';
import { outlinesAndExtents, type OutlineAssets } from '../renderer/item-outlines';
import { baseSize } from '../renderer/item-placement';
import type { ShownItems } from './grouping';

export interface WrittenItems extends ShownItems {
  readonly images: OutlineAssets['images'];
}

export function writtenItems(
  pkg: DashboardPackage,
  file: DashboardFile,
  screenIndex: number,
): WrittenItems | Refusal {
  const screen = file.dashboard.Screens?.[screenIndex];
  if (!screen) return { error: 'No such screen.' };
  const base = baseSize(file.dashboard);
  if (!base) return { error: 'The dashboard has no usable base size.' };
  const assets = outlineAssets(pkg, file);
  return {
    screen: { fileName: file.fileName, screenIndex },
    items: screen.Items ?? [],
    base,
    current: true,
    images: assets.images,
    ...outlinesAndExtents(base, screen, assets),
  };
}

function outlineAssets(pkg: DashboardPackage, file: DashboardFile): OutlineAssets {
  const images = new Map<string, LoadedImage<Size>>();
  for (const descriptor of file.dashboard.Images ?? []) {
    const { Name, Extension, Width, Height } = descriptor;
    if (Name === undefined || Extension === undefined) continue;
    const bytes = bytesOf(file, descriptor);
    if (!bytes) continue;
    if (Width !== undefined && Height !== undefined) {
      const size = { width: Width, height: Height };
      images.set(Name, { size, bitmap: size });
    } else {
      const read = readImageFile(bytes);
      if (read.ok) images.set(Name, { size: null, bitmap: read.image.pixels ?? read.image.size });
    }
  }
  return {
    images,
    widgets: new Map(
      pkg.widgets.map((widget) => [
        widget.fileName.toLowerCase(),
        { dashboard: widget.dashboard, images: new Map() },
      ]),
    ),
    widgetScreens: new Map(),
    layerCopies: new Map(),
  };
}
