import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatDuration,
  localDateTicks,
  parseDateTime,
  parseDuration,
} from './temporal-text';

const ms = 10000n;

describe('formatDuration', () => {
  it('writes m:ss.fff', () => {
    expect(formatDuration(0n)).toBe('0:00.000');
    expect(formatDuration(83456n * ms)).toBe('1:23.456');
    expect(formatDuration(5n * ms)).toBe('0:00.005');
    expect(formatDuration(7509n * ms)).toBe('0:07.509');
  });

  it('keeps counting minutes past an hour', () => {
    expect(formatDuration(3723004n * ms)).toBe('62:03.004');
  });

  it('drops sub-millisecond ticks and writes negative durations with a sign', () => {
    expect(formatDuration(83456n * ms + 9999n)).toBe('1:23.456');
    expect(formatDuration(-83456n * ms)).toBe('-1:23.456');
  });
});

describe('parseDuration', () => {
  it('reads m:ss.fff', () => {
    expect(parseDuration('1:23.456')).toBe(83456n * ms);
    expect(parseDuration('0:00.000')).toBe(0n);
    expect(parseDuration('62:03.004')).toBe(3723004n * ms);
  });

  it('reads a shorter fraction as tenths or hundredths, and no fraction', () => {
    expect(parseDuration('1:23.4')).toBe(83400n * ms);
    expect(parseDuration('1:23.45')).toBe(83450n * ms);
    expect(parseDuration('1:23')).toBe(83000n * ms);
  });

  it('reads a negative duration and ignores surrounding spaces', () => {
    expect(parseDuration('-0:01.500')).toBe(-1500n * ms);
    expect(parseDuration(' 1:23.456 ')).toBe(83456n * ms);
  });

  it.each(['', '83.456', '1:2.456', '1:60.000', '1:23.4567', '1:23.', 'a:bc', '1:23:45'])(
    'refuses %j',
    (text) => {
      expect(parseDuration(text)).toBeUndefined();
    },
  );

  it('reads back what it writes', () => {
    for (const ticks of [0n, 1n * ms, 59999n * ms, 600000n * ms, -12345n * ms]) {
      expect(parseDuration(formatDuration(ticks))).toBe(ticks);
    }
  });
});

describe('dates', () => {
  // 2026-12-21 13:05:07 as DateTime ticks.
  const ticks = 639334551070000000n;

  it('takes the local wall-clock time of a date, whatever the time zone', () => {
    expect(localDateTicks(new Date(2026, 11, 21, 13, 5, 7))).toBe(ticks);
    expect(localDateTicks(new Date(2026, 11, 21, 13, 5, 7, 250))).toBe(ticks + 250n * ms);
    expect(localDateTicks(new Date(1970, 0, 1))).toBe(621355968000000000n);
  });

  it('writes and reads the date picker text', () => {
    expect(formatDateTime(ticks)).toBe('2026-12-21 13:05:07');
    expect(formatDateTime(ticks + 999n * ms)).toBe('2026-12-21 13:05:07');
    expect(parseDateTime('2026-12-21 13:05:07')).toBe(ticks);
    expect(parseDateTime('2026-12-21 13:05')).toBe(ticks - 7n * 1000n * ms);
    expect(formatDateTime(621355968000000000n)).toBe('1970-01-01 00:00:00');
  });

  it.each(['', '2026-12-21', '2026-02-30 10:00:00', '2026-12-21 24:00:00', '21/12/2026 13:05'])(
    'refuses the date text %j',
    (text) => {
      expect(parseDateTime(text)).toBeUndefined();
    },
  );
});
