import { describe, expect, it } from 'vitest';
import { colourOffer } from './insert-colour';

const at = (marked: string, explicit = true, colourSetting = true) => {
  const position = marked.indexOf('|');
  return colourOffer(marked.replace('|', ''), position, position, explicit, colourSetting);
};

describe('the offer to insert a colour', () => {
  it('is first where a colour is expected', () => {
    expect(at('maptwocolors(1, 0, 1, |')).toEqual({ from: 22, to: 22, expected: true });
    expect(at('len(|')).toEqual({ from: 4, to: 4, expected: false });
  });

  it('is found by typing its name, over what was typed', () => {
    expect(at('if([x], Col|', false)).toEqual({ from: 8, to: 11, expected: true });
    expect(at('ins|', false)).toEqual({ from: 0, to: 3, expected: true });
    expect(at('if([x], ab|', false)).toBeNull();
  });

  it('takes the place of a selected placeholder', () => {
    expect(colourOffer('len(text)', 4, 8, true, false)).toEqual({
      from: 4,
      to: 8,
      expected: false,
    });
  });

  it.each(["'|'", '[|', 'prop(|', '1 |', '|len(1)'])('is not at %s', (marked) => {
    expect(at(marked)).toBeNull();
  });

  it('is not listed by itself while nothing is typed', () => {
    expect(at('len(|', false)).toBeNull();
  });
});
