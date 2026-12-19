const epochTicks = 621355968000000000n;
const ticksPerSecond = 10000000n;
export const maxDateTicks = 3155378975999999999n;
const months =
  'january february march april may june july august september october november december'.split(
    ' ',
  );

function monthNumber(text: string): number {
  return /^\d+$/.test(text)
    ? Number(text)
    : months.findIndex((month) => month === text || month.slice(0, 3) === text) + 1;
}

function wallDate(ticks: bigint): Date {
  return new Date(Number((ticks / ticksPerSecond) * 1000n - epochTicks / 10000n));
}

export function parseDateTicks(
  text: string,
  referenceDate: bigint | undefined,
): bigint | undefined {
  let input = text.trim().toLowerCase();
  const weekday =
    /^(?<weekday>sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?),?\s+/.exec(
      input,
    );
  if (weekday) input = input.slice(weekday[0].length);
  const time =
    /(?:^|(?:t|\s+))(?<hour>\d{1,2})(?:(?::(?<minute>\d{1,2})(?::(?<second>\d{1,2})(?:\.(?<fraction>\d{1,7}))?)?)(?:\s*(?<designator>am|pm))?|\s*(?<hourDesignator>am|pm))(?:\s*(?:(?<utc>z|gmt)|(?<offset>[+-]\d{1,2}(?::?\d{2})?)))?$/.exec(
      input,
    );
  input = time?.index === undefined ? input : input.slice(0, time.index).trim();
  const fields = input.split(/\s*[-/,]\s*|\s+/);
  let [first = '', middle = '', last = ''] = fields;
  if ((!input && !time) || fields.length > 3 || (input && fields.some((field) => !field)))
    return undefined;
  const reference =
    referenceDate === undefined || referenceDate < 0n || referenceDate > maxDateTicks
      ? undefined
      : wallDate(referenceDate);
  let month: number;
  let day: number;
  let year: number;
  if (!input) {
    if (!reference) return undefined;
    year = reference.getUTCFullYear();
    month = reference.getUTCMonth() + 1;
    day = reference.getUTCDate();
  } else {
    if (/^\d{3,4}$/.test(first)) {
      [first, middle, last] = [middle, last || '1', first];
    } else if (/[a-z]/.test(middle)) {
      [first, middle] = [middle, first];
    }
    month = monthNumber(first);
    if ((middle && !/^\d{1,4}$/.test(middle)) || (last && !/^\d{1,4}$/.test(last)))
      return undefined;
    if (!last && middle.length >= 3) {
      [middle, last] = ['1', middle];
    }
    if (!middle || (!last && !reference)) return undefined;
    day = Number(middle);
    year = last ? Number(last) : (reference?.getUTCFullYear() ?? 0);
    if (last && last.length <= 2) year += year < 30 ? 2000 : 1900;
  }
  const parts = time?.groups;
  let hour = Number(parts?.hour ?? 0);
  const minute = Number(parts?.minute ?? 0);
  const second = Number(parts?.second ?? 0);
  const designator = parts?.designator ?? parts?.hourDesignator;
  if (designator) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (designator === 'pm' ? 12 : 0);
  }
  if (
    year < 1 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  )
    return undefined;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  if (date.getUTCDate() !== day) return undefined;
  const weekdayName = weekday?.groups?.weekday;
  if (
    weekdayName &&
    weekdayName.slice(0, 3) !== ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][date.getUTCDay()]
  )
    return undefined;
  const offset = parts?.offset;
  let offsetMinutes = 0;
  if (offset) {
    const [hours = '', minutes = ''] = offset
      .slice(1)
      .replace(/^(\d{1,2})(\d{2})$/, '$1:$2')
      .split(':');
    if (Number(minutes) > 59) return undefined;
    offsetMinutes = (60 * Number(hours) + Number(minutes)) * (offset.startsWith('-') ? -1 : 1);
    if (Math.abs(offsetMinutes) > 840) return undefined;
  }
  const ticks =
    BigInt(date.getTime() - offsetMinutes * 60000) * 10000n +
    epochTicks +
    BigInt((parts?.fraction ?? '').padEnd(7, '0'));
  return ticks >= 0n && ticks <= maxDateTicks ? ticks : undefined;
}

export function dateText(ticks: bigint): string {
  const date = wallDate(ticks);
  const iso = date.toISOString();
  return `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)} ${iso.slice(11, 19)}`;
}

export function durationText(ticks: bigint): string {
  const magnitude = ticks < 0n ? -ticks : ticks;
  const seconds = magnitude / ticksPerSecond;
  const days = seconds / 86400n;
  const parts = [(seconds / 3600n) % 24n, (seconds / 60n) % 60n, seconds % 60n];
  const fraction = magnitude % ticksPerSecond;
  return (
    (ticks < 0n ? '-' : '') +
    (days ? `${days.toString()}.` : '') +
    parts.map((part) => part.toString().padStart(2, '0')).join(':') +
    (fraction ? `.${fraction.toString().padStart(7, '0')}` : '')
  );
}
