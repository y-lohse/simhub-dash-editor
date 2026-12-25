import { describe, expect, it } from 'vitest';
import { readColorText, type ArgbColor } from './color-text';
import { colourLiterals, colourPlace, recoloured } from './colour-literals';

const found = (source: string, colourSetting = true) =>
  colourLiterals(source, colourSetting).map(({ from, to }) => source.slice(from, to));

describe('which texts are colours', () => {
  it.each(["'#D2CD2E'", "'#ff2e57d2'", "'#abc'", "'#8abc'", "'#fff '"])(
    '%s in every form the reader accepts, wherever it stands',
    (literal) => {
      expect(found(literal, false)).toEqual([literal]);
      expect(found(`'a' + ${literal}`, false)).toEqual([literal]);
      expect(found(`if([x], ${literal}, 1)`, false)).toEqual([literal]);
    },
  );

  it.each([
    "'#ff'",
    "'#fffff'",
    "'#ggg'",
    "' #fff'",
    "'sc#1,0,0'",
    "'abc'",
    "'#fff\t'",
    '"#fff"',
    "'#fff",
  ])('%s is none', (literal) => {
    expect(found(literal)).toEqual([]);
  });

  it.each([
    "[x] == '#fff'",
    "'#fff' = [x]",
    "[x] != '#fff'",
    "[x] <> '#fff'",
    "[x] == ('#fff')",
    "[x] == if([y], '#fff', '#000')",
    "if([y], '#fff', '#000') == [x]",
    "prop('#fff')",
    "format([x], '#000')",
    "format([x], if([y], '#000', '#0000'))",
    "[#fff] + '#'",
    "#'#fff'#",
  ])('not in %s', (source) => {
    expect(found(source)).toEqual([]);
  });

  it.each([
    "'red'",
    "('red')",
    "if([x], 'red', 'Blue')",
    "[x] ? 'red' : 'blue'",
    "isnull([x], 'red')",
    "if([a], 'red', if([b], ([c] ? 'blue' : 'lime'), 'transparent'))",
  ])('names as the result of a colour setting: %s', (source) => {
    expect(found(source)).toEqual(source.match(/'[^']*'/g));
    expect(found(source, false)).toEqual([]);
  });

  it('names as colour arguments, also in branches, in any formula', () => {
    const source = "maptwocolors([v], 0, 1, 'red', if([x], 'blue', 'lime'))";
    expect(found(source, false)).toEqual(["'red'", "'blue'", "'lime'"]);
    expect(found("MapThreeColors(1, 0, 1, 2, 'red', 'red', 'red')", false)).toHaveLength(3);
  });

  it.each([
    "maptwocolors('red', 0, 1, [a], [b])",
    "'red' + 'x'",
    "if([x] == 'red', 1, 2)",
    "if('red', 1, 2)",
    "isnull('red')",
    "len('red')",
    "[x] == 'red' ? 1 : 2",
    "'red' ? 1 : 2",
    "prop('red')",
    "[red] + if([x], 1, 2) + 'red'",
    "if([x], 'red', 'blue') + 'x'",
  ])('no name in %s', (source) => {
    expect(found(source)).toEqual([]);
  });

  it('keeps finding them in a formula still being typed', () => {
    expect(found("if([x], 'red', ")).toEqual(["'red'"]);
    expect(found("maptwocolors([v], 0, 1, '#fff', 'red'")).toEqual(["'#fff'", "'red'"]);
    expect(found("if([x], '#fff', 'unclosed\r\n, '#000')")).toEqual(["'#fff'", "'#000'"]);
  });

  it('gives positions after accents, astral characters and Windows line breaks', () => {
    const source = "if([é] == '😀 é',\r\n\t'#D2CD2E', '#2e57d2')";
    expect(colourLiterals(source, true).map(({ from }) => from)).toEqual([
      source.indexOf("'#D2"),
      source.indexOf("'#2e"),
    ]);
  });
});

describe('where a colour can be written', () => {
  const at = (marked: string, colourSetting = true) => {
    const from = marked.indexOf('|');
    const to = marked.lastIndexOf('|');
    const source = marked.replaceAll('|', '');
    return colourPlace(source, from, to > from ? to - 1 : from, colourSetting);
  };

  it.each(['|', 'if([x], |, 1)', 'maptwocolors(1, 0, 1, |startColour|, 2)', '[x] ? | : 2'])(
    'expects one at %s',
    (marked) => {
      expect(at(marked)).toBe('expected');
    },
  );

  it.each(['if(|, 1, 2)', '[x] == |', "'a' + |", '1 and |', 'len(|)'])(
    'allows one at %s',
    (marked) => {
      expect(at(marked)).toBe('possible');
    },
  );

  it('allows one as the result of another setting', () => {
    expect(at('if([x], |', false)).toBe('possible');
  });

  it.each(["'a|b'", "'#fff'|", '[x] |', 'len |()', '|[x]', '(1) |', 'prop(|)', 'format(1, |)'])(
    'none at %s',
    (marked) => {
      expect(at(marked)).toBeNull();
    },
  );
});

describe('the new text of a colour', () => {
  const argb = (text: string): ArgbColor => {
    const color = readColorText(text);
    if (color === null) throw new Error(text);
    return color;
  };

  it.each([
    // Six digits stay six unless transparency is added.
    ['#D2CD2E', '#FF0000', '#FF0000'],
    ['#d2cd2e', '#FF00AA', '#ff00aa'],
    ['#123456', '#FF00AA', '#FF00AA'],
    ['#D2cd2e', '#FF00AA', '#FF00AA'],
    ['#D2CD2E', '#80FF0000', '#80FF0000'],
    ['#d2cd2e', '#80FF0000', '#80ff0000'],
    // Eight stay eight, also without transparency.
    ['#330ebd42', '#FF0000', '#ffff0000'],
    ['#FF0EBD42', '#330000FF', '#330000FF'],
    // Short forms stay short while the colour can be written so.
    ['#abc', '#FF0000', '#f00'],
    ['#abc', '#123456', '#123456'],
    ['#ABC', '#88FF0000', '#8F00'],
    ['#abc', '#80FF0000', '#80ff0000'],
    ['#8abc', '#FF0000', '#ff00'],
    ['#8abc', '#FF123456', '#ff123456'],
    // A name becomes a code.
    ['red', '#0000FF', '#0000FF'],
    ['Red', '#800000FF', '#800000FF'],
    ['#fff ', '#000000', '#000 '],
  ])('%s picked as %s is %s', (written, picked, expected) => {
    expect(recoloured(written, argb(picked))).toBe(expected);
  });

  it.each(['#D2cd2E', 'red', 'Transparent', '#abc'])('%s stays for the same colour', (written) => {
    expect(recoloured(written, argb(written))).toBe(written);
  });
});
