// Pictures dropped on the canvas: added to the shown screen's file, each with an image item.
import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import type { DashboardPackage, Item } from '../model/dashboard';
import { addImages, type NewImage } from '../model/edit-images';
import { updateItem } from '../model/edit-dashboard';
import { withImageSize } from '../model/image-size';
import { withSetting } from '../model/item-settings';
import { addItem, newItem, newItemName } from '../model/new-items';
import type { Box, Size } from '../renderer/geometry';
import { itemOutlines } from '../renderer/item-outlines';
import type { ScreenAssets } from '../renderer/render-screen';
import { addTarget, type AddTarget } from './add-target';
import { pointerToDashboard, type Placement, type Point } from './dashboard-point';
import { clickedBox } from './draw-box';
import { droppedImages } from './dropped-files';
import { readPictures } from './read-pictures';
import type { ScreenRef } from './shown-screen';
import type { OnEdit } from './use-setting-edit';

/** How far apart the items of several pictures dropped at once are, in dashboard pixels. */
const STEP = 20;

interface Options {
  dashboardPackage: DashboardPackage;
  screen: ScreenRef;
  items: readonly Item[];
  selected: readonly string[];
  /** What the canvas draws, to find where a container is; null while nothing is drawn. */
  drawing: {
    screen: Parameters<typeof itemOutlines>[1];
    assets: ScreenAssets<ImageBitmap | HTMLCanvasElement>;
  } | null;
  base: Size | null;
  placement: Placement | null;
  preview: boolean;
  select: (paths: readonly string[]) => void;
  onEdit: OnEdit;
  /** Brings the settings into view. */
  onPlaced: () => void;
}

export interface ImageDrop {
  readonly onDrop: (event: DragEvent<HTMLElement>) => void;
  readonly notice: string | null;
  readonly dismiss: () => void;
}

export function useImageDrop(options: Options): ImageDrop {
  const [notice, setNotice] = useState<string | null>(null);
  // Reading the files takes a while, in which the dashboard may change.
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const drop = async (files: readonly File[], pointer: Point) => {
    const read = await readPictures(files);
    const { dashboardPackage, screen, items, selected, drawing, base, placement } = latest.current;
    if (read.images.length === 0 || drawing === null || base === null || placement === null) {
      const undrawn =
        read.images.length > 0 ? ['The screen is not drawn, so nothing was added to it.'] : [];
      setNotice([...read.messages, ...undrawn].join(' ') || null);
      return;
    }
    const point = pointerToDashboard(pointer, placement);
    const from = {
      x: Math.min(Math.max(point.x, 0), base.width),
      y: Math.min(Math.max(point.y, 0), base.height),
    };
    const target = addTarget(items, selected, itemOutlines(base, drawing.screen, drawing.assets));
    const added = withImageItems(dashboardPackage, screen, target, read.images, from, base);
    latest.current.onEdit(
      (current) => (current === dashboardPackage ? added.dashboardPackage : current),
      Symbol(),
    );
    latest.current.select(added.paths);
    latest.current.onPlaced();
    const locked =
      target.locked === null
        ? []
        : [`“${target.locked}” is locked, so the new items were added outside it.`];
    setNotice([...read.messages, ...locked].join(' ') || null);
  };

  return {
    onDrop: (event) => {
      const files = droppedImages(event);
      if (files === null) return;
      if (options.preview) {
        setNotice('Leave Preview to add images.');
        return;
      }
      const { left, top } = event.currentTarget.getBoundingClientRect();
      void drop(files, { x: event.clientX - left, y: event.clientY - top });
    },
    notice,
    dismiss: () => {
      setNotice(null);
    },
  };
}

function withImageItems(
  dashboardPackage: DashboardPackage,
  screen: ScreenRef,
  target: AddTarget,
  images: readonly NewImage[],
  from: Point,
  base: Size,
): { dashboardPackage: DashboardPackage; paths: string[] } {
  const { fileName, screenIndex } = screen;
  const on = { fileName, screenIndex, container: target.container };
  const added = addImages(dashboardPackage, fileName, images);
  let next = added.dashboardPackage;
  const paths = images.map(({ image }, index) => {
    // A picture larger than the screen is shrunk to fit it, which `AutoSize` would undo.
    const fit = Math.min(1, base.width / image.size.width, base.height / image.size.height);
    const size = {
      width: Math.max(1, Math.round(image.size.width * fit)),
      height: Math.max(1, Math.round(image.size.height * fit)),
    };
    const box: Box = clickedBox(
      size,
      { x: from.x + index * STEP, y: from.y + index * STEP },
      target.matrix,
    );
    const blank = newItem('ImageItem', newItemName(next, on, 'ImageItem'), box, false);
    const shown = withSetting(blank, 'Image', added.names[index] ?? '');
    const item = fit < 1 ? shown : withSetting(shown, 'AutoSize', true);
    const placed = addItem(next, on, item);
    next = placed.dashboardPackage;
    const file = [next.main, ...next.widgets].find((each) => each.fileName === fileName);
    next = updateItem(next, fileName, screenIndex, placed.path, (current) =>
      withImageSize(current, file?.dashboard.Images ?? []),
    );
    return placed.path;
  });
  return { dashboardPackage: next, paths };
}
