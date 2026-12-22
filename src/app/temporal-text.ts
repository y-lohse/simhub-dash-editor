const TICKS_PER_MS = 10000n;
const TICKS_PER_SECOND = 1000n * TICKS_PER_MS;
const TICKS_PER_MINUTE = 60n * TICKS_PER_SECOND;
/** DateTime ticks of 1970-01-01 00:00. */
const EPOCH_TICKS = 621355968000000000n;

/** A duration as `m:ss.fff` (minutes unbounded, sub-millisecond ticks dropped). */
export function formatDuration(ticks: bigint): string {
  const sign = ticks < 0n ? '-' : '';
  const magnitude = ticks < 0n ? -ticks : ticks;
  const minutes = magnitude / TICKS_PER_MINUTE;
  const seconds = (magnitude % TICKS_PER_MINUTE) / TICKS_PER_SECOND;
  const ms = (magnitude % TICKS_PER_SECOND) / TICKS_PER_MS;
  return `${sign}${String(minutes)}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Reads `m:ss`, `m:ss.f`, `m:ss.ff` or `m:ss.fff`, optionally negative; undefined otherwise. */
export function parseDuration(text: string): bigint | undefined {
  const match = /^(-?)(\d+):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (match === null) return undefined;
  const [, sign = '', minutes = '0', seconds = '0', fraction = ''] = match;
  const ticks =
    BigInt(minutes) * TICKS_PER_MINUTE +
    BigInt(seconds) * TICKS_PER_SECOND +
    BigInt(fraction.padEnd(3, '0')) * TICKS_PER_MS;
  return sign === '-' ? -ticks : ticks;
}

/** The DateTime ticks of `date`'s local wall-clock time, as SimHub's local `DateTime` holds it. */
export function localDateTicks(date: Date): bigint {
  const wallClockMs = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
  return BigInt(wallClockMs) * TICKS_PER_MS + EPOCH_TICKS;
}

/** DateTime ticks as the date picker's `YYYY-MM-DD HH:mm:ss` text (milliseconds dropped). */
export function formatDateTime(ticks: bigint): string {
  const date = new Date(Number((ticks - EPOCH_TICKS) / TICKS_PER_MS));
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-` +
    `${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:` +
    pad(date.getUTCSeconds())
  );
}

/** Reads the date picker's `YYYY-MM-DD HH:mm(:ss)` text as DateTime ticks; undefined otherwise. */
export function parseDateTime(text: string): bigint | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (match === null) return undefined;
  const [year, month, day, hours, minutes, seconds] = match.slice(1).map((part) => Number(part));
  if (year === undefined || month === undefined || day === undefined) return undefined;
  const ms = Date.UTC(year, month - 1, day, hours ?? 0, minutes ?? 0, seconds || 0);
  const date = new Date(ms);
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  if ((hours ?? 0) > 23 || (minutes ?? 0) > 59 || (seconds || 0) > 59) return undefined;
  return BigInt(ms) * TICKS_PER_MS + EPOCH_TICKS;
}
