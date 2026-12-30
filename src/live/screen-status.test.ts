import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../model/dashboard';
import { parseDjson } from '../model/parse-djson';
import { computeDashboardFrame } from './compute-frame';
import { createLiveState } from './live-state';
import { screenFormulaResult } from './screen-choice';

function file(fileName: string, screens: JsonObject[]) {
  const read = parseDjson(strToU8(JSON.stringify({ Screens: screens })), fileName);
  if (!read.ok) throw new Error(read.error.message);
  return { fileName, dashboard: read.value, metadata: null, images: null };
}

const values = { inputs: new Map(), field: [], hardware: new Map() };
const time = { nowMs: 0, random: () => 0 };
const formula = (Expression: string) => ({ Expression });

describe('what a screen formula gave last', () => {
  it('says whether it held, and why not', () => {
    const main = file('Main.djson', [
      { ScreenEnabledExpression: formula('2') },
      { ScreenEnabledExpression: formula('0') },
      { ScreenEnabledExpression: formula("'x'") },
      {},
      { IsOverlayLayer: true, OverlayTriggerExpression: formula('1') },
      { IsOverlayLayer: true, OverlayTriggerExpression: formula('0') },
    ]);
    const state = createLiveState();
    computeDashboardFrame(main, [], 'driving', null, values, time, state);
    const enabled = (index: number) =>
      screenFormulaResult(state, main, index, 'ScreenEnabledExpression');
    expect(enabled(0)?.value).toBe(true);
    expect(enabled(1)?.value).toBe(false);
    expect(enabled(2)).toMatchObject({ value: false, result: 'x' });
    expect(enabled(2)?.problems).toHaveLength(1);
    expect(enabled(3)).toBeNull();
    expect(screenFormulaResult(state, main, 4, 'OverlayTriggerExpression')?.value).toBe(true);
    expect(screenFormulaResult(state, main, 5, 'OverlayTriggerExpression')?.value).toBe(false);
  });

  it('keeps where a broken formula fails, for the editor to mark it', () => {
    const main = file('Main.djson', [{ ScreenEnabledExpression: formula('1 +') }]);
    const state = createLiveState();
    computeDashboardFrame(main, [], 'driving', null, values, time, state);
    const found = screenFormulaResult(state, main, 0, 'ScreenEnabledExpression');
    expect(found?.failure?.source).toBe('1 +');
    expect(found?.problems).toContain(found?.failure?.reason);
  });

  it('is computed for a widget file while one of its screens is shown', () => {
    const main = file('Main.djson', [{}]);
    const widget = file('Page.djson', [{}, { ScreenEnabledExpression: formula('1') }]);
    const state = createLiveState();
    computeDashboardFrame(
      main,
      [widget],
      'driving',
      { file: widget, screenIndex: 0 },
      values,
      time,
      state,
    );
    expect(screenFormulaResult(state, widget, 1, 'ScreenEnabledExpression')?.value).toBe(true);
  });
});
