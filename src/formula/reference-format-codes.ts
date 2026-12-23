import type { FormatCodeEntry, FormatTarget } from './reference-types';

function code(
  targets: readonly FormatTarget[],
  alone: boolean,
  written: string,
  codes: readonly string[],
  summary: string,
  words: string,
): FormatCodeEntry {
  return {
    form: 'format code',
    group: 'Format codes',
    name: `${written} (${targets.join(' and ')}, ${alone ? 'on its own' : 'in a pattern'})`,
    written,
    codes,
    formats: targets,
    alone,
    summary,
    searchWords: ['format', ...targets, ...words.split(' ')],
  };
}

const digits = 'A number after the letter sets how many decimals.';

/** A standard number format: one letter, in either case. */
const numberLetter = (letter: string, summary: string, words: string) =>
  code(['number'], true, letter, [letter, letter.toLowerCase()], summary, words);
const numberPart = (written: string, codes: readonly string[], summary: string, words: string) =>
  code(['number'], false, written, codes, summary, words);
const durationLetter = (written: string, codes: readonly string[], summary: string) =>
  code(['duration'], true, written, codes, summary, 'time lap');
const durationPart = (written: string, summary: string, words: string) =>
  code(['duration'], false, written, [written.charAt(0)], summary, words);
const dateLetter = (written: string, codes: readonly string[], summary: string, words: string) =>
  code(['date'], true, written, codes, summary, words);
const datePart = (written: string, summary: string, words: string) =>
  code(['date'], false, written, [written.charAt(0)], summary, words);
const temporalPart = (written: string, codes: readonly string[], summary: string, words: string) =>
  code(['duration', 'date'], false, written, codes, summary, words);

export const formatCodeReferenceEntries: readonly FormatCodeEntry[] = [
  numberPart(
    '0',
    ['0'],
    'A digit that is always shown, as 0 if there is none.',
    'digit leading zero decimals',
  ),
  numberPart('#', ['#'], 'A digit that is shown only if needed.', 'digit optional decimals'),
  numberPart('.', ['.'], 'The decimal point.', 'decimals dot'),
  numberPart(
    ',',
    [','],
    'Between digits, separates thousands. At the end of the whole part, divides by 1000 for each comma.',
    'thousands separator comma scale',
  ),
  numberPart(
    '%',
    ['%'],
    'Multiplies the number by 100 and shows a percent sign.',
    'percentage percent',
  ),
  numberPart(
    '‰',
    ['‰'],
    'Multiplies the number by 1000 and shows a per mille sign.',
    'permille thousand',
  ),
  numberPart(
    'E0, e0',
    ['E0', 'e0'],
    'Power of ten notation. `E+0` also shows a plus sign; more zeros give more digits.',
    'scientific exponent',
  ),
  numberPart(
    ';',
    [';'],
    'Separates the patterns for positive numbers, negative numbers and zero.',
    'sections negative zero sign',
  ),
  numberPart(
    '\'text\', "text"',
    ["'", '"'],
    'Shows the text between the quotes as it is.',
    'literal text unit quotes',
  ),
  numberPart('\\', ['\\'], 'Shows the next character as it is.', 'escape literal backslash'),
  numberLetter('C', `Currency, with the sign ¤. ${digits}`, 'money currency'),
  numberLetter(
    'D',
    'Whole numbers only: a number after the letter sets the minimum number of digits.',
    'integer digits leading zeros',
  ),
  numberLetter('E', `Power of ten notation. ${digits}`, 'scientific exponent'),
  numberLetter(
    'F',
    'Fixed number of decimals: the number after the letter, or 2 without one.',
    'fixed decimals round',
  ),
  numberLetter(
    'G',
    'The general form. A number after the letter sets how many significant digits.',
    'general default significant',
  ),
  numberLetter('N', `Thousands separated by commas. ${digits}`, 'thousands separator'),
  numberLetter(
    'P',
    `Percentage: the number times 100, followed by a space and %. ${digits}`,
    'percentage percent',
  ),
  numberLetter(
    'R',
    'Every digit needed to keep the exact value. Numbers with decimals only.',
    'exact round trip precision',
  ),
  numberLetter(
    'X',
    'Hexadecimal, for whole numbers only. A lower case `x` gives lower case digits.',
    'hexadecimal hex',
  ),

  durationLetter(
    'c, t, T',
    ['c', 't', 'T'],
    'Two-digit hours, minutes and seconds, with days and seven decimals when there are any.',
  ),
  durationLetter(
    'g',
    ['g'],
    'Hours, minutes and seconds; days and fractions of a second only when there are any.',
  ),
  durationLetter('G', ['G'], 'The full form: days, hours, minutes, seconds and seven decimals.'),
  durationPart('d', 'Whole days. Repeat the letter for leading zeros.', 'days'),
  durationPart('h, hh', 'Hours, 0 to 23; `hh` always two digits.', 'hours'),
  durationPart('m, mm', 'Minutes, 0 to 59; `mm` always two digits.', 'minutes lap time'),
  durationPart('s, ss', 'Seconds, 0 to 59; `ss` always two digits.', 'seconds lap time'),
  durationPart(
    'f … fffffff',
    'Fraction of a second, one digit per letter.',
    'tenths hundredths milliseconds decimals',
  ),
  durationPart(
    'F … FFFFFFF',
    'Fraction of a second without trailing zeros.',
    'tenths hundredths milliseconds decimals',
  ),

  dateLetter('d', ['d'], 'Short date: month/day/year.', 'short date day'),
  dateLetter('D', ['D'], 'Long date with the day and month written out.', 'long date weekday'),
  dateLetter('t', ['t'], 'Hours and minutes.', 'short time clock'),
  dateLetter('T', ['T'], 'Hours, minutes and seconds.', 'long time clock'),
  dateLetter('f', ['f'], 'Long date, hours and minutes.', 'date time'),
  dateLetter('F', ['F'], 'Long date, hours, minutes and seconds.', 'date time full'),
  dateLetter('g', ['g'], 'Short date, hours and minutes.', 'date time'),
  dateLetter('G', ['G'], 'Short date, hours, minutes and seconds.', 'date time default'),
  dateLetter('M, m', ['M', 'm'], 'Month name and day.', 'month day'),
  dateLetter('Y, y', ['Y', 'y'], 'Year and month name.', 'year month'),
  dateLetter(
    'o, O',
    ['o', 'O'],
    'Year-month-day and time with seven decimals, in the international standard form.',
    'iso round trip',
  ),
  dateLetter(
    'r, R',
    ['r', 'R'],
    'The form used in internet messages, ending in GMT.',
    'rfc internet gmt',
  ),
  dateLetter('s', ['s'], 'Year-month-day, then `T` and the time.', 'sortable iso'),
  dateLetter('u', ['u'], 'Year-month-day and time, ending in `Z`.', 'sortable universal utc'),
  dateLetter('U', ['U'], 'Long date, hours, minutes and seconds.', 'universal full'),
  datePart(
    'd … dddd',
    '`d` and `dd` are the day of the month, `ddd` the short day name, `dddd` the full day name.',
    'day weekday',
  ),
  datePart(
    'M … MMMM',
    '`M` and `MM` are the month number, `MMM` the short month name, `MMMM` the full month name.',
    'month',
  ),
  datePart(
    'y … yyyy',
    '`y` and `yy` are the last two digits of the year, `yyyy` the whole year.',
    'year',
  ),
  datePart('g', 'The era, `A.D.`', 'era'),
  datePart('h, hh', 'Hour from 1 to 12; `hh` always two digits.', 'hours 12 clock'),
  datePart('H, HH', 'Hour from 0 to 23; `HH` always two digits.', 'hours 24 clock'),
  datePart('m, mm', 'Minutes; `mm` always two digits.', 'minutes clock'),
  datePart('s, ss', 'Seconds; `ss` always two digits.', 'seconds clock'),
  datePart('t, tt', '`t` is `A` or `P`, `tt` is `AM` or `PM`.', 'am pm morning afternoon'),
  datePart('f … fffffff', 'Fraction of a second, one digit per letter.', 'tenths milliseconds'),
  datePart('F … FFFFFFF', 'Fraction of a second without trailing zeros.', 'tenths milliseconds'),
  datePart('K', 'Time zone. It shows nothing.', 'timezone'),
  datePart('z … zzz', 'Offset from UTC, always zero: `+0`, `+00` or `+00:00`.', 'timezone offset'),
  code(
    ['date'],
    false,
    ': /',
    [':', '/'],
    'The separators of times and dates.',
    'separator colon slash',
  ),

  temporalPart(
    '\'text\', "text"',
    ["'", '"'],
    'Shows the text between the quotes as it is.',
    'literal text quotes separator',
  ),
  temporalPart(
    '\\',
    ['\\'],
    'Shows the next character as it is.',
    'escape literal backslash colon dot',
  ),
  temporalPart(
    '%',
    ['%'],
    'Put before a single letter to use it as a whole pattern.',
    'single letter percent',
  ),
];
