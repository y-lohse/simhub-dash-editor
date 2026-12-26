import { useCallback, useMemo } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import {
  pointerTurn,
  rotateItem,
  turnedRotation,
  whyNotRotatable,
  writtenRotation,
} from '../model/rotate-items';
import { applyInverse, type Matrix, type Point } from '../renderer/geometry';
import type { Drawing } from './drawn-items';
import { containerMatrix } from './move-direction';
import { itemAtPath } from './problem-item';
import { rotationCentre } from './rotate-zones';
import type { ScreenRef } from './shown-screen';
import { useEditSession } from './use-edit-session';
import type { OnEdit } from './use-setting-edit';

export interface ItemRotate {
  readonly dragging: boolean;
  /** The angle being dragged to; null without a drag. */
  readonly angle: number | null;
  /** Whether the item at `path` can be turned. */
  readonly offered: (path: string) => boolean;
  /** Starts turning the item at `path` with the pointer at the dashboard point `from`. */
  readonly start: (path: string, drawing: Drawing, from: Point) => void;
  /** Puts the pointer at the dashboard point `at`; `inSteps` with Shift. */
  readonly to: (at: Point, inSteps: boolean) => void;
  /** Ends the drag, keeping the item as it is. */
  readonly finish: () => void;
}

interface Rotating {
  readonly path: string;
  /** `Rotation` when the drag started. */
  readonly rotation: number;
  /** Places the item's container, which a skew may slant: the item turns evenly only inside it. */
  readonly container: Matrix;
  /** In the container's coordinates, as `from`, where the pointer was pressed. */
  readonly centre: Point;
  readonly from: Point;
}

interface Input {
  /** How far the pointer went around the centre, in degrees. */
  readonly by: number;
  readonly inSteps: boolean;
}

const REST: Input = { by: 0, inSteps: false };
const MODIFIERS = ['Shift'];

/** Turning an item of the shown screen; `live` says whether formulas hold their values. */
export function useItemRotate(
  dashboardPackage: DashboardPackage,
  screen: ScreenRef,
  live: boolean,
  onEdit: OnEdit,
): ItemRotate {
  const { fileName, screenIndex } = screen;
  const apply = useCallback(
    (
      _source: DashboardPackage,
      start: DashboardPackage,
      { path, rotation }: Rotating,
      { by, inSteps }: Input,
    ) => {
      const next = turnedRotation(rotation, by, inSteps);
      // The start itself, so that a drag back leaves no undo step.
      return next === rotation ? start : rotateItem(start, fileName, screenIndex, path, next);
    },
    [fileName, screenIndex],
  );
  const session = useEditSession(dashboardPackage, screen, live, onEdit, {
    apply,
    rest: REST,
    modifiers: MODIFIERS,
  });
  const { shown, current, start: begin, to: give, finish } = session;

  const offered = useCallback(
    (path: string) => {
      const file = [dashboardPackage.main, ...dashboardPackage.widgets].find(
        (found) => found.fileName === fileName,
      );
      const items = file?.dashboard.Screens?.[screenIndex]?.Items ?? [];
      // What is drawn may be a frame older than the dashboard.
      return itemAtPath(items, path) !== undefined && whyNotRotatable(items, path, live) === null;
    },
    [dashboardPackage, fileName, screenIndex, live],
  );
  const start = useCallback(
    (path: string, drawing: Drawing, from: Point) => {
      const { items } = current();
      const item = itemAtPath(items, path);
      const centre = rotationCentre(drawing.outlines, path);
      if (item === undefined || centre === null) return;
      if (whyNotRotatable(items, path, live) !== null) return;
      const container = containerMatrix(drawing.outlines, drawing.items, path);
      begin([path], {
        path,
        rotation: writtenRotation(item),
        container,
        centre: applyInverse(container, centre),
        from: applyInverse(container, from),
      });
    },
    [current, begin, live],
  );
  const to = useCallback(
    (at: Point, inSteps: boolean) => {
      give(({ container, centre, from }) => ({
        by: pointerTurn(centre, from, applyInverse(container, at)),
        inSteps,
      }));
    },
    [give],
  );

  const angle =
    shown === null
      ? null
      : turnedRotation(shown.data.rotation, shown.input.by, shown.input.inSteps);
  const dragging = shown !== null;
  return useMemo(
    () => ({ dragging, angle, offered, start, to, finish }),
    [dragging, angle, offered, start, to, finish],
  );
}
