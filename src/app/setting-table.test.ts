import { describe, expect, it } from 'vitest';
import type { Item } from '../model/dashboard';
import { SETTINGS } from './setting-table';

const offered = (kind: Item['kind']) =>
  SETTINGS.filter((setting) => setting.kinds.includes(kind)).map((setting) => setting.key);

describe('the settings table', () => {
  it('offers a layer only what SimHub applies to it', () => {
    expect(offered('Layer')).toEqual([
      'Name',
      'Visible',
      'Opacity',
      'BlinkEnabled',
      'BlinkDelay',
      'BlinkPhasisInverted',
      'RenderingSkip',
      'MinimumRefreshIntervalMS',
      'Repetitions',
      'RepeatTopOffset',
      'RepeatLeftOffset',
    ]);
  });

  it('offers an item of an unknown type its name, box and visibility', () => {
    expect(offered('Opaque')).toEqual(['Name', 'Left', 'Top', 'Width', 'Height', 'Visible']);
  });
});
