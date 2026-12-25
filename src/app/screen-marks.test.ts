import { describe, expect, it } from 'vitest';
import { screenMarks } from './screen-marks';

const formula = { Expression: '1' };

describe('screenMarks', () => {
  it.each([
    [{ InGameScreen: true, PitScreen: true }, 'Driving · Pits', 'Shows when: Driving, Pits'],
    [{}, 'No role', 'No role'],
    [
      { IdleScreen: true, ScreenEnabledExpression: formula },
      'Idle · ƒ',
      'Shows when: Idle, has an on/off formula',
    ],
    [{ IsOverlayLayer: true, InGameScreen: true }, 'Overlay', 'Overlay screen'],
    [
      { IsBackgroundLayer: true, IsForegroundLayer: true },
      'Background + Foreground',
      'Background and Foreground screen',
    ],
  ])('marks %j', (screen, text, description) => {
    expect(screenMarks(screen, true)).toEqual({ text, description });
  });

  it('leaves out roles and formula where they have no effect', () => {
    expect(screenMarks({ InGameScreen: true, ScreenEnabledExpression: formula }, false)).toBeNull();
    expect(screenMarks({ IsOverlayLayer: true }, false)?.text).toBe('Overlay');
  });
});
