import { dateText, durationText, maxDateTicks } from './dates';
import { problem } from './values';

export const ticksPerSecond = 10_000_000n;

export function durationParts(ticks: bigint) {
  const magnitude = ticks < 0n ? -ticks : ticks;
  const seconds = magnitude / ticksPerSecond;
  return {
    days: seconds / 86_400n,
    totalHours: seconds / 3600n,
    hours: (seconds / 3600n) % 24n,
    minutes: (seconds / 60n) % 60n,
    seconds: seconds % 60n,
    fraction: String(magnitude % ticksPerSecond).padStart(7, '0'),
    sign: ticks < 0n ? '-' : '',
  };
}

const pad = (value: number | bigint, width: number) => String(value).padStart(width, '0');

function customTemporal(
  pattern: string,
  token: (symbol: string, count: number) => string | undefined,
  removeEmptyFractionPoint: boolean,
) {
  let result = '';
  const invalid = () => problem(`Invalid temporal format: ${pattern}`);
  for (let i = 0; i < pattern.length;) {
    const symbol = pattern.charAt(i++);
    if (symbol === '\\') {
      if (i === pattern.length) return invalid();
      result += pattern.charAt(i++);
    } else if (symbol === '"' || symbol === "'") {
      while (i < pattern.length && pattern.charAt(i) !== symbol) {
        if (pattern.charAt(i) === '\\') i++;
        result += pattern.charAt(i++);
      }
      if (i >= pattern.length) return invalid();
      i++;
    } else {
      let count = 1;
      let specifier = symbol;
      if (symbol === '%') {
        specifier = pattern.charAt(i++);
        if (!specifier || '%\\\'"'.includes(specifier)) return invalid();
      } else {
        while (i < pattern.length && pattern.charAt(i) === symbol) {
          count++;
          i++;
        }
      }
      const part = token(specifier, count);
      if (part === undefined) return invalid();
      if (removeEmptyFractionPoint && specifier === 'F' && part === '' && result.endsWith('.'))
        result = result.slice(0, -1);
      result += part;
    }
  }
  return result;
}

export function formatDuration(ticks: bigint, pattern: string) {
  if (!pattern || pattern === 'c' || pattern === 't' || pattern === 'T') return durationText(ticks);
  const { days, hours, minutes, seconds, fraction, sign } = durationParts(ticks);
  if (pattern === 'g' || pattern === 'G') {
    const long = pattern === 'G';
    const tail = long ? fraction : fraction.replace(/0+$/, '');
    const time = [pad(hours, long ? 2 : 1), pad(minutes, 2), pad(seconds, 2)].join(':');
    return sign + (long || days > 0n ? `${String(days)}:` : '') + time + (tail ? `.${tail}` : '');
  }
  if (pattern.length === 1) return problem(`Invalid TimeSpan format: ${pattern}`);
  return customTemporal(
    pattern,
    (symbol, count) => {
      switch (symbol) {
        case 'd':
          return count <= 8 ? pad(days, count) : undefined;
        case 'h':
          return count <= 2 ? pad(hours, count) : undefined;
        case 'm':
          return count <= 2 ? pad(minutes, count) : undefined;
        case 's':
          return count <= 2 ? pad(seconds, count) : undefined;
        case 'f':
          return count <= 7 ? fraction.slice(0, count) : undefined;
        case 'F':
          return count <= 7 ? fraction.slice(0, count).replace(/0+$/, '') : undefined;
      }
    },
    false,
  );
}

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const shortDate = 'MM/dd/yyyy';
const longDate = 'dddd, dd MMMM yyyy';
const shortTime = 'HH:mm';
const longTime = 'HH:mm:ss';
const datePatterns = new Map([
  ['d', shortDate],
  ['D', longDate],
  ['t', shortTime],
  ['T', longTime],
  ['f', `${longDate} ${shortTime}`],
  ['F', `${longDate} ${longTime}`],
  ['g', `${shortDate} ${shortTime}`],
  ['G', `${shortDate} ${longTime}`],
  ['M', 'MMMM dd'],
  ['m', 'MMMM dd'],
  ['Y', 'yyyy MMMM'],
  ['y', 'yyyy MMMM'],
  ['o', "yyyy-MM-dd'T'HH:mm:ss.fffffffK"],
  ['O', "yyyy-MM-dd'T'HH:mm:ss.fffffffK"],
  ['r', "ddd, dd MMM yyyy HH:mm:ss 'GMT'"],
  ['R', "ddd, dd MMM yyyy HH:mm:ss 'GMT'"],
  ['s', "yyyy-MM-dd'T'HH:mm:ss"],
  ['u', "yyyy-MM-dd HH:mm:ss'Z'"],
  ['U', `${longDate} ${longTime}`],
]);

export function formatDateTime(ticks: bigint, pattern: string) {
  if (ticks < 0n || ticks > maxDateTicks) return problem('DateTime ticks outside range');
  if (!pattern || pattern === 'G') return dateText(ticks);
  const effective = pattern.length === 1 ? datePatterns.get(pattern) : pattern;
  if (effective === undefined) return problem(`Invalid DateTime format: ${pattern}`);
  const date = new Date(Number(ticks / 10_000n - 62_135_596_800_000n));
  const month = date.getUTCMonth() + 1;
  const hour = date.getUTCHours();
  const fraction = pad(ticks % ticksPerSecond, 7);
  return customTemporal(
    effective,
    (symbol, count) => {
      switch (symbol) {
        case 'd': {
          const name = weekdays[date.getUTCDay()] ?? '';
          return count < 3 ? pad(date.getUTCDate(), count) : count === 3 ? name.slice(0, 3) : name;
        }
        case 'M': {
          const name = months[month - 1] ?? '';
          return count < 3 ? pad(month, count) : count === 3 ? name.slice(0, 3) : name;
        }
        case 'y':
          return pad(date.getUTCFullYear() % (count < 3 ? 100 : 10_000), count);
        case 'g':
          return 'A.D.';
        case 'h':
          return pad(hour % 12 || 12, Math.min(2, count));
        case 'H':
          return pad(hour, Math.min(2, count));
        case 'm':
          return pad(date.getUTCMinutes(), Math.min(2, count));
        case 's':
          return pad(date.getUTCSeconds(), Math.min(2, count));
        case 't':
          return (hour < 12 ? 'AM' : 'PM').slice(0, count);
        case 'f':
          return count <= 7 ? fraction.slice(0, count) : undefined;
        case 'F':
          return count <= 7 ? fraction.slice(0, count).replace(/0+$/, '') : undefined;
        case 'K':
          return '';
        case 'z':
          return count === 1 ? '+0' : count === 2 ? '+00' : '+00:00';
        default:
          return symbol.repeat(count);
      }
    },
    true,
  );
}
