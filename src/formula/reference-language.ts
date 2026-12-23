import type { OperatorEntry, ReferenceEntry, ValueEntry } from './reference-types';

function operator(
  written: string,
  spellings: string,
  operands: OperatorEntry['operands'],
  summary: string,
  words: string,
): OperatorEntry {
  return {
    form: 'operator',
    group: 'Operators and conditions',
    name: written,
    written,
    spellings: spellings.split(' '),
    operands,
    summary,
    searchWords: words.split(' '),
  };
}

function value(name: string, written: string, summary: string, words: string): ValueEntry {
  return {
    form: 'value',
    group: 'Writing values',
    name,
    written,
    summary,
    searchWords: words.split(' '),
  };
}

export const languageReferenceEntries: readonly ReferenceEntry[] = [
  operator(
    'a + b',
    '+',
    2,
    'Adds two numbers. If `a` is text, joins `b` to the end of it.',
    'add plus sum join combine concatenate text',
  ),
  operator('a - b', '-', 2, 'Subtracts `b` from `a`.', 'subtract minus difference'),
  operator('a * b', '*', 2, 'Multiplies two numbers.', 'multiply times product'),
  operator('a / b', '/', 2, 'Divides `a` by `b`, keeping the decimals.', 'divide division ratio'),
  operator(
    'a % b',
    '%',
    2,
    'Returns the remainder of `a` divided by `b`.',
    'modulo remainder rest every',
  ),
  operator(
    '-a',
    '-',
    1,
    'Turns a positive number negative, and a negative one positive.',
    'negative minus opposite',
  ),
  operator(
    'a = b',
    '= ==',
    2,
    'True if the two values are equal. Also written `==`.',
    'equals equal same compare',
  ),
  operator(
    'a != b',
    '!= <>',
    2,
    'True if the two values differ. Also written `<>`.',
    'not equal different compare',
  ),
  operator('a < b', '<', 2, 'True if `a` is less than `b`.', 'less smaller below under compare'),
  operator(
    'a <= b',
    '<=',
    2,
    'True if `a` is less than or equal to `b`.',
    'less smaller at most compare',
  ),
  operator('a > b', '>', 2, 'True if `a` is greater than `b`.', 'greater more above over compare'),
  operator(
    'a >= b',
    '>=',
    2,
    'True if `a` is greater than or equal to `b`.',
    'greater more at least compare',
  ),
  operator(
    'a and b',
    'and &&',
    2,
    'True if both are true. Also written `&&`.',
    'both logic condition',
  ),
  operator(
    'a or b',
    'or ||',
    2,
    'True if at least one is true. Also written `||`.',
    'either any logic condition',
  ),
  operator(
    'not a',
    '! not',
    1,
    'True if `a` is false, and false if it is true. Also written `!a`.',
    'negate opposite invert logic',
  ),
  operator(
    'a & b',
    '&',
    2,
    'Keeps the bits set in both numbers. Both are whole numbers from 0 to 65535.',
    'bitwise and mask bits',
  ),
  operator(
    'a | b',
    '|',
    2,
    'Keeps the bits set in either number. Both are whole numbers from 0 to 65535.',
    'bitwise or mask bits',
  ),
  operator(
    'a ^ b',
    '^',
    2,
    'Keeps the bits set in only one of the two numbers. It is not a power. Both are whole numbers from 0 to 65535.',
    'bitwise xor exclusive power bits',
  ),
  operator(
    'a << b',
    '<<',
    2,
    'Moves the bits of `a` left by `b` places. Both are whole numbers from 0 to 65535.',
    'bitwise shift bits',
  ),
  operator(
    'a >> b',
    '>>',
    2,
    'Moves the bits of `a` right by `b` places. Both are whole numbers from 0 to 65535.',
    'bitwise shift bits',
  ),
  operator(
    '~a',
    '~',
    1,
    'Inverts every bit of a whole number from 0 to 65535.',
    'bitwise complement invert bits',
  ),
  operator(
    'condition ? a : b',
    '? :',
    3,
    'Returns `a` if the condition is true, otherwise `b`. A second `? :` inside it goes in parentheses.',
    'if else choose ternary condition',
  ),

  value(
    'Numbers',
    '12, -3, 0.5, 1e3',
    'Digits, with a dot before decimals. `e` multiplies by a power of ten.',
    'number digit decimal negative integer exponent',
  ),
  value('Text', "'text'", 'Text goes between single quotes.', 'string quotes words letters'),
  value(
    'Special characters in text',
    String.raw`\' \\ \n \r \t \uXXXX`,
    String.raw`Inside quotes: \' is a quote, \\ a backslash, \n a new line, \r a carriage return, \t a tab, and \u followed by four hexadecimal digits any Unicode character.`,
    'escape quote apostrophe backslash newline line break tab unicode symbol degree',
  ),
  value(
    'True and false',
    'true, false',
    'The two yes-or-no values, written without quotes.',
    'boolean yes no on off',
  ),
  value(
    'Colours',
    "'Red', '#RRGGBB', '#AARRGGBB'",
    'A colour is text: a standard colour name, or `#` and hexadecimal digits for red, green and blue, optionally preceded by opacity. The short forms `#RGB` and `#ARGB` also work.',
    'colour color hex opacity transparency alpha rgb argb',
  ),
  value(
    'Colours with decimals',
    "'sc#R,G,B', 'sc#A,R,G,B'",
    'A colour as numbers from 0 to 1 for red, green and blue, optionally preceded by opacity.',
    'colour color scrgb opacity',
  ),
  value(
    'Dates',
    '#12/31/2026 14:30:00#',
    'A date goes between `#` signs, as month/day/year or year-month-day, with an optional time.',
    'date time day calendar clock',
  ),
  value(
    'Inputs',
    '[Name]',
    'Returns the current value of an input.',
    'input telemetry data property brackets game',
  ),
  value(
    'Variables',
    '[variable.Name]',
    'Returns the value of a dashboard variable.',
    'dashboard variable brackets',
  ),
  value(
    'Parentheses',
    '(a + b) * c',
    'What is in parentheses is worked out first.',
    'brackets order precedence grouping',
  ),
];
