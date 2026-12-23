import { describe, expect, it } from 'vitest';
import type { ScreenChoice } from '../live/screen-choice';
import { nextAutoChoice, sameScreen } from './shown-screen';

function choice(screenIndex: number | null, reasons: string[] = []): ScreenChoice {
  return {
    screenIndex,
    mode: 'inGame',
    enabled: [],
    problems: reasons.map((reason) => ({
      file: 'Test.djson',
      screen: 'Race',
      property: 'ScreenEnabledExpression',
      reason,
    })),
  };
}

describe('nextAutoChoice', () => {
  it('keeps the shown choice while the screen and problems stay the same', () => {
    const shown = nextAutoChoice(null, choice(1, ['a']));
    expect(nextAutoChoice(shown, choice(1, ['a']))).toBe(shown);
  });

  it('takes a new choice when the screen or a problem changes', () => {
    const shown = nextAutoChoice(null, choice(1, ['a']));
    expect(nextAutoChoice(shown, choice(2, ['a']))).toEqual({
      screenIndex: 2,
      problems: [
        { file: 'Test.djson', screen: 'Race', property: 'ScreenEnabledExpression', reason: 'a' },
      ],
    });
    expect(nextAutoChoice(shown, choice(1, ['b']))).not.toBe(shown);
    expect(nextAutoChoice(shown, choice(1))).not.toBe(shown);
  });
});

describe('sameScreen', () => {
  it('compares file and screen index', () => {
    const race = { fileName: 'Test.djson', screenIndex: 0 };
    expect(sameScreen(race, { ...race })).toBe(true);
    expect(sameScreen(race, { ...race, screenIndex: 1 })).toBe(false);
    expect(sameScreen(race, { ...race, fileName: 'Widget.djson' })).toBe(false);
    expect(sameScreen(null, race)).toBe(false);
  });
});
