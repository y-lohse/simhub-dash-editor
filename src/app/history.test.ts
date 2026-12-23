import { describe, expect, it } from 'vitest';
import type { DashboardPackage } from '../model/dashboard';
import { renameScreen, updateScreen } from '../model/edit-dashboard';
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
  changedTo(history, renameScreen(history.present, 'Test.djson', 0, name), gesture);
const nameOf = (history: History) => history.present.main.dashboard.Screens?.[0]?.Name;

describe('history', () => {
  const first = rename(startHistory(opened), 'first');
  const second = rename(first, 'second');

  it('gives back the very same packages on undo and redo', () => {
    expect(undone(second).present).toBe(first.present);
    expect(undone(undone(second)).present).toBe(opened);
    expect(redone(undone(undone(second))).present).toBe(first.present);
    expect(redone(redone(undone(undone(second)))).present).toBe(second.present);
  });

  it('starts empty, and stays as it is at either end', () => {
    const start = startHistory(opened);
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
    const copy = updateScreen(moved.present, 'Test.djson', 0, (screen) => ({
      ...screen,
      Name: 'first',
    }));
    expect(copy).not.toBe(first.present);
    expect(changedTo(moved, copy, drag).present).toBe(first.present);
  });

  it('starts a new step when a gesture goes on after an undo', () => {
    const drag = Symbol();
    const moved = rename(rename(first, 'a', drag), 'b', drag);
    const onward = rename(undone(moved), 'c', drag);
    expect(undone(onward).present).toBe(first.present);
  });
});
