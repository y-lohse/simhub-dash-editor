import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { renameScreen, updateScreen } from '../model/edit-dashboard';
import { guidesOf, newGuide, NO_GUIDES, withGuide, withoutGuide } from './guides';
import { changedTo, redone, startHistory, undone, type Gesture, type History } from './history';

const opened: DashboardPackage = {
  folderName: 'Test',
  main: {
    fileName: 'Test.djson',
    dashboard: { Screens: [{ Name: 'Race' }] },
    metadata: null,
    images: null,
  },
  widgets: [],
  fonts: [],
  otherFiles: [],
};

const rename = (history: History, name: string, gesture?: Gesture) =>
  changedTo(
    history,
    { dashboardPackage: renameScreen(history.present.dashboardPackage, 'Test.djson', 0, name) },
    gesture,
  );
const nameOf = (history: History) =>
  history.present.dashboardPackage.main.dashboard.Screens?.[0]?.Name;

describe('history', () => {
  const start = startHistory(opened, NO_GUIDES);
  const first = rename(start, 'first');
  const second = rename(first, 'second');

  it('gives back the very same packages on undo and redo', () => {
    expect(undone(second).present).toBe(first.present);
    expect(undone(undone(second)).present).toBe(start.present);
    expect(start.present.dashboardPackage).toBe(opened);
    expect(redone(undone(undone(second))).present).toBe(first.present);
    expect(redone(redone(undone(undone(second)))).present).toBe(second.present);
  });

  it('starts empty, and stays as it is at either end', () => {
    expect(undone(start)).toBe(start);
    expect(redone(start)).toBe(start);
    expect(redone(second)).toBe(second);
  });

  it('drops what could be redone on a new change', () => {
    const changed = rename(undone(second), 'other');
    expect(redone(changed)).toBe(changed);
    expect(undone(changed).present).toBe(first.present);
  });

  it('adds no step for a change to the same value', () => {
    expect(rename(second, 'second')).toBe(second);
    const before = undone(second);
    expect(rename(before, 'first')).toBe(before);
  });

  it('makes one step of a gesture, and another of the next one', () => {
    const drag = Symbol();
    const next = Symbol();
    const dragged = rename(rename(rename(first, 'a', drag), 'b', drag), 'c', drag);
    const again = rename(rename(dragged, 'd', next), 'e', next);
    expect(nameOf(again)).toBe('e');
    expect(undone(again).present).toBe(dragged.present);
    expect(undone(undone(again)).present).toBe(first.present);
    expect(redone(undone(undone(again))).present).toBe(dragged.present);
  });

  it('adds no step for a change to the same value inside a gesture', () => {
    const drag = Symbol();
    const started = rename(first, 'first', drag);
    expect(started).toBe(first);
    const moved = rename(started, 'a', drag);
    expect(rename(moved, 'a', drag)).toBe(moved);
    // The gesture's own step, not merged into the one before it.
    expect(undone(moved).present).toBe(first.present);
  });

  it('leaves no step, and what could be redone, when a gesture ends where it began', () => {
    const before = undone(second);
    const drag = Symbol();
    const back = rename(rename(before, 'a', drag), 'first', drag);
    expect(back.present).toBe(before.present);
    expect(back).toEqual(before);
    expect(redone(back).present).toBe(second.present);

    const onward = rename(back, 'b', drag);
    expect(undone(onward).present).toBe(first.present);
  });

  it('compares the content, not the objects, to tell that a gesture ended where it began', () => {
    const drag = Symbol();
    const moved = rename(first, 'a', drag);
    const copy = updateScreen(moved.present.dashboardPackage, 'Test.djson', 0, (screen) => ({
      ...screen,
      Name: 'first',
    }));
    expect(copy).not.toBe(first.present.dashboardPackage);
    expect(changedTo(moved, { dashboardPackage: copy }, drag).present).toBe(first.present);
  });

  it('starts a new step when a gesture goes on after an undo', () => {
    const drag = Symbol();
    const moved = rename(rename(first, 'a', drag), 'b', drag);
    const onward = rename(undone(moved), 'c', drag);
    expect(undone(onward).present).toBe(first.present);
  });

  it('undoes and redoes adding, moving and removing a guide, in order with the edits', () => {
    const guide = newGuide('x', 100);
    const added = changedTo(start, { guides: withGuide(start.present.guides, '#1', guide) });
    const renamed = rename(added, 'renamed');
    const moved = changedTo(renamed, {
      guides: withGuide(renamed.present.guides, '#1', { ...guide, at: 40 }),
    });
    const removed = changedTo(moved, {
      guides: withoutGuide(moved.present.guides, '#1', guide.id),
    });

    const shown = (history: History) => [
      nameOf(history),
      ...guidesOf(history.present.guides, '#1').map(({ at }) => at),
    ];
    let history = removed;
    const seen = [shown(history)];
    for (const step of [undone, undone, undone, undone, redone, redone, redone, redone]) {
      history = step(history);
      seen.push(shown(history));
    }
    const forward = [['Race'], ['Race', 100], ['renamed', 100], ['renamed', 40], ['renamed']];
    expect(seen).toEqual([...forward.toReversed(), ...forward.slice(1)]);
    // Undoing a guide leaves the very dashboard there: nothing of it is computed anew.
    expect(undone(removed).present.dashboardPackage).toBe(removed.present.dashboardPackage);
  });

  it('makes one step of a dashboard and its guides changed in one gesture', () => {
    const copy = Symbol();
    const edited = rename(first, 'copied', copy);
    const guides = withGuide(edited.present.guides, '#2', newGuide('y', 5));
    expect(undone(changedTo(edited, { guides }, copy)).present).toBe(first.present);
  });

  it('adds no step for guides that stay as they are', () => {
    const guide = newGuide('x', 100);
    const added = changedTo(start, { guides: withGuide(NO_GUIDES, '#1', guide) });
    const { guides } = added.present;
    expect(changedTo(added, { guides: withGuide(guides, '#1', { ...guide }) })).toBe(added);
    expect(changedTo(added, { guides: withoutGuide(guides, '#1', -1) })).toBe(added);
  });
});
