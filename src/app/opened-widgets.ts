// Which screen is on the canvas, and through which widget items it was opened:
// docs/decisions/0023-widgets-on-their-own-canvas.md.
import type { OpenedStep } from '../live/opened-widget';
import { itemAtPath, itemsWithPaths, SCREEN } from '../model/containers';
import {
  ITEM_ID,
  type DashboardFile,
  type DashboardPackage,
  type ItemId,
  type WidgetItem,
} from '../model/dashboard';
import { fileWithIdentity } from '../model/file-identity';
import { screenIdentity } from '../model/screen-identity';
import { widgetFileNamed } from '../model/widget-files';
import { canShow, wayToWidget } from '../model/widget-uses';
import { heldPlace, holdScreen, type HeldScreen, type ScreenRef } from './shown-screen';
import type { GameScreen } from './watch-game';

interface Canvas {
  readonly held: HeldScreen;
  /**
   * Whether the screen follows the game instead: the one SimHub would show on the dashboard, the one
   * the item shows for an opened widget. False for one picked by hand.
   */
  readonly follows: boolean;
}

/** A canvas something was opened from, showing `held` meanwhile. */
export interface CanvasAbove extends Canvas {
  /** The widget item opened on it; null for a widget file opened without one. */
  readonly opened: { readonly id: ItemId; readonly path: string } | null;
}

export interface ScreenPick extends Canvas {
  /** The canvases it was opened from, the dashboard's first; none for the dashboard itself. */
  readonly above: readonly CanvasAbove[];
}

/** What the live loop computes for a pick. */
export interface LivePick {
  readonly screen: ScreenRef;
  readonly opened: readonly OpenedStep[];
  /** Which copy is opened; the same screen of another copy has another key. */
  readonly key: string;
}

/** What each canvas shows when it follows the game, as of the last frame. */
export interface Followed {
  /** The screen SimHub would show of the dashboard. */
  readonly choice: number | null;
  /** The screen each opened item shows, the outermost first. */
  readonly pages: readonly number[];
}

export function openedKey({ above }: ScreenPick): string {
  return above.map(({ held, opened }) => opened?.id ?? held.fileName).join('/');
}

/** The first canvas computed: the dashboard, or a widget file opened without an item. */
const firstComputed = ({ above }: ScreenPick) =>
  above.findLastIndex(({ opened }) => opened === null) + 1;

/** What to compute for `pick`; with `still`, a screen that follows the game stays as held. */
export function livePick(
  dashboardPackage: DashboardPackage,
  pick: ScreenPick,
  still: boolean,
): LivePick | null {
  const from = firstComputed(pick);
  const [root, ...others] = [...pick.above.slice(from), pick];
  if (others.length === 0 && root.follows && !still) return null;
  const opened = pick.above.slice(from).flatMap(({ opened: item }, index): OpenedStep[] => {
    const next = others[index];
    const file = next && fileNamed(dashboardPackage, next.held.fileName);
    if (item === null || next === undefined || file === undefined) return [];
    const follows = next === pick && pick.follows && !still;
    return [{ path: item.path, file, screenIndex: follows ? null : next.held.screenIndex }];
  });
  return { screen: root.held, opened, key: openedKey(pick) };
}

/**
 * `pick` in this version of the dashboard, itself when nothing in it changed: items followed to where
 * they are now, and closed down to the canvas whose item is gone or no longer shows the file.
 */
export function keptPick(dashboardPackage: DashboardPackage, pick: ScreenPick): ScreenPick {
  const above: CanvasAbove[] = [];
  for (const [index, canvas] of pick.above.entries()) {
    const next = (pick.above[index + 1] ?? pick).held.file;
    const kept = keptAbove(dashboardPackage, canvas, next);
    if (kept === null) {
      return { held: heldPlace(dashboardPackage, canvas.held), follows: canvas.follows, above };
    }
    above.push(kept);
  }
  const held = heldPlace(dashboardPackage, pick.held);
  const same = held === pick.held && above.every((canvas, i) => canvas === pick.above[i]);
  return same ? pick : { ...pick, held, above };
}

function keptAbove(
  dashboardPackage: DashboardPackage,
  canvas: CanvasAbove,
  /** The identity of the file opened from it. */
  openedFile: string,
): CanvasAbove | null {
  const { held, opened } = canvas;
  const file = fileWithIdentity(dashboardPackage, openedFile);
  if (file === undefined || (file.dashboard.Screens ?? []).length === 0) return null;
  const shows = file.fileName;
  const now = heldPlace(dashboardPackage, held);
  if (opened === null) return now === held ? canvas : { ...canvas, held: now };
  const { fileName } = now;
  const screens = fileNamed(dashboardPackage, fileName)?.dashboard.Screens ?? [];
  const there = itemAtPath(screens[now.screenIndex]?.Items ?? [], opened.path);
  if (there?.[ITEM_ID] === opened.id) {
    if (!canShow(there, shows)) return null;
    return now === held ? canvas : { ...canvas, held: now };
  }
  for (const [screenIndex, { Items = [] }] of screens.entries()) {
    for (const { item, path } of itemsWithPaths(Items, SCREEN)) {
      if (item[ITEM_ID] !== opened.id) continue;
      if (!canShow(item, shows)) return null;
      const place = holdScreen(dashboardPackage, { fileName, screenIndex });
      return { ...canvas, held: place, opened: { id: opened.id, path } };
    }
  }
  return null;
}

/**
 * Opens the widget item of the canvas showing `from`, which shows the screen `screenIndex` of the
 * file it names; null when the item or the file is not there any more.
 */
export function openItem(
  dashboardPackage: DashboardPackage,
  pick: ScreenPick,
  from: ScreenRef,
  item: WidgetItem,
  screenIndex: number,
): ScreenPick | null {
  const file = widgetFileNamed(dashboardPackage.widgets, item.props.FileName);
  const items =
    fileNamed(dashboardPackage, from.fileName)?.dashboard.Screens?.[from.screenIndex]?.Items ?? [];
  const id = item[ITEM_ID];
  const place = itemsWithPaths(items, SCREEN).find((other) => other.item[ITEM_ID] === id);
  if (file === undefined || id === undefined || place === undefined) return null;
  const opened = { id, path: place.path };
  return {
    held: holdScreen(dashboardPackage, { fileName: file.fileName, screenIndex }),
    follows: true,
    above: [
      ...pick.above,
      { held: holdScreen(dashboardPackage, from), follows: pick.follows, opened },
    ],
  };
}

/**
 * Shows a screen chosen by hand while the canvas shows `from`. One of the canvas's own file, or of
 * one above, is shown there, for the same copy; another widget file is opened as the first item
 * naming it shows it, or by itself without one.
 */
export function pickScreen(
  dashboardPackage: DashboardPackage,
  pick: ScreenPick,
  from: ScreenRef,
  screen: ScreenRef,
): ScreenPick {
  const held = holdScreen(dashboardPackage, screen);
  const { fileName } = screen;
  if (fileName === pick.held.fileName) return { held, follows: false, above: pick.above };
  const level = pick.above.findIndex((canvas) => canvas.held.fileName === fileName);
  if (level >= 0 || fileName === dashboardPackage.main.fileName) {
    return { held, follows: false, above: pick.above.slice(0, Math.max(level, 0)) };
  }
  const dashboard = pick.above[0] ?? {
    held: holdScreen(dashboardPackage, from),
    follows: pick.follows,
  };
  const way = wayToWidget(dashboardPackage, fileName);
  const fromMain = way[0]?.fileName === dashboardPackage.main.fileName;
  const items = way.map((use, index): CanvasAbove => ({
    held: holdScreen(dashboardPackage, use),
    // A widget file by itself has nothing to follow.
    follows: index > 0 || (fromMain && dashboard.follows),
    opened: { id: use.id, path: use.path },
  }));
  return {
    held,
    follows: false,
    above: fromMain ? items : [{ ...dashboard, opened: null }, ...items],
  };
}

/** Lets the canvas follow the game again. A widget file without an item leaves for the dashboard. */
export function followed(pick: ScreenPick): ScreenPick {
  const [dashboard] = pick.above;
  const alone = pick.above.at(-1)?.opened === null;
  if (alone && dashboard !== undefined) return { held: dashboard.held, follows: true, above: [] };
  return pick.follows ? pick : { ...pick, follows: true };
}

/** Keeps the canvas on `held`, as if it had been picked by hand. */
export function stayOn(pick: ScreenPick, held: HeldScreen): ScreenPick {
  if (!pick.follows || held.fileName !== pick.held.fileName) return pick;
  return { ...pick, held, follows: false };
}

/**
 * The pick to compute during a drag or while typing, `began` being the screen on the canvas when it
 * started: a canvas that follows the game shows it meanwhile. What static mode holds is left alone.
 */
export function pinnedPick(
  dashboardPackage: DashboardPackage,
  pick: ScreenPick,
  began: HeldScreen,
): ScreenPick {
  const held = heldPlace(dashboardPackage, began);
  return pick.follows && held.fileName === pick.held.fileName ? { ...pick, held } : pick;
}

/**
 * The screen SimHub would show on the canvas of `pick`, `shows` being computed from
 * `dashboardPackage`: the opened copy's, or the dashboard's for one that has no copy. Null until it
 * is computed for this canvas.
 */
export function gameScreen(
  dashboardPackage: DashboardPackage,
  pick: ScreenPick,
  choice: number | null,
  opened: { readonly key: string; readonly pages: readonly number[] } | null,
): GameScreen | null {
  const copy = (pick.above.at(-1)?.opened ?? null) !== null;
  if (copy && opened?.key !== openedKey(pick)) return null;
  const file = copy ? fileWithIdentity(dashboardPackage, pick.held.file) : dashboardPackage.main;
  const screenIndex = copy ? (opened?.pages.at(-1) ?? null) : choice;
  if (file === undefined || screenIndex === null) return null;
  return {
    canvas: copy ? `${openedKey(pick)}/${pick.held.file}` : '',
    screen: screenIdentity(file.dashboard.Screens?.[screenIndex], screenIndex),
  };
}

/**
 * Goes back to `pick.above[level]`, on the screen with the opened item. It follows the game again if
 * it did and that shows this screen now.
 */
export function backTo(pick: ScreenPick, level: number, { choice, pages }: Followed): ScreenPick {
  const canvas = pick.above[level];
  if (canvas === undefined) return pick;
  const { held, follows, opened } = canvas;
  const first = firstComputed(pick);
  const shows = level === 0 ? choice : pages[level - first - 1];
  return {
    held,
    follows: follows && (opened === null || shows === held.screenIndex),
    above: pick.above.slice(0, level),
  };
}

function fileNamed(
  { main, widgets }: DashboardPackage,
  fileName: string,
): DashboardFile | undefined {
  return [main, ...widgets].find((file) => file.fileName === fileName);
}
