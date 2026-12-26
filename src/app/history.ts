// Undo and redo: docs/decisions/0007-editing-the-open-dashboard.md.
import { sameComputed } from '../live/reuse-computed';
import type { DashboardPackage } from '../model/dashboard';
import type { Guides } from './guides';

/** One drag or one edited field: a symbol made when it starts and passed with each of its changes. */
export type Gesture = symbol;

/** What undo and redo bring back. The guides are no part of the dashboard (decision 0031). */
export interface Version {
  readonly dashboardPackage: DashboardPackage;
  readonly guides: Guides;
}

export interface History {
  readonly present: Version;
  /** What undo goes back to, the next one last. */
  readonly past: readonly Version[];
  /** What redo goes forward to, the next one last. */
  readonly future: readonly Version[];
  /** The gesture that made the latest step, while it can go on, and the history before it. */
  readonly gesture: { readonly id: Gesture; readonly before: History } | null;
}

export function startHistory(dashboardPackage: DashboardPackage, guides: Guides): History {
  return { present: { dashboardPackage, guides }, past: [], future: [], gesture: null };
}

/**
 * The history after a `change` to `present`: a new step, or part of the latest one when both have
 * the same `gesture`. A gesture that ends where it began leaves no step.
 */
export function changedTo(history: History, change: Partial<Version>, gesture?: Gesture): History {
  const present = { ...history.present, ...change };
  const { dashboardPackage, guides } = history.present;
  if (present.dashboardPackage === dashboardPackage && present.guides === guides) return history;
  if (gesture !== undefined && history.gesture?.id === gesture) {
    const { before } = history.gesture;
    // By content: moving something back makes new objects.
    return sameComputed(present, before.present) ? before : { ...history, present };
  }
  return {
    present,
    past: [...history.past, history.present],
    future: [],
    gesture: gesture === undefined ? null : { id: gesture, before: { ...history, gesture: null } },
  };
}

export function undone(history: History): History {
  const present = history.past.at(-1);
  if (present === undefined) return history;
  return {
    present,
    past: history.past.slice(0, -1),
    future: [...history.future, history.present],
    gesture: null,
  };
}

export function redone(history: History): History {
  const present = history.future.at(-1);
  if (present === undefined) return history;
  return {
    present,
    past: [...history.past, history.present],
    future: history.future.slice(0, -1),
    gesture: null,
  };
}
