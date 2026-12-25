// Where the rulers' marks and the guides are drawn, along one axis of the canvas area.

/** The width of a ruler in CSS pixels: the room a fitted dashboard keeps to the edges. */
export const RULER_SIZE = 16;

/** The least room for a number, and between two marks, in CSS pixels. */
const NUMBER_ROOM = 50;
const MARK_ROOM = 4;

export interface RulerMark {
  /** In dashboard pixels. */
  readonly at: number;
  readonly numbered: boolean;
}

/**
 * The marks of a ruler `length` CSS pixels long, at zoom `scale`, with the dashboard's edge at
 * `origin`. They are on whole dashboard pixels, 1, 2 or 5 times a power of ten apart.
 */
export function rulerMarks(scale: number, origin: number, length: number): RulerMark[] {
  let power = 1;
  while (power * 10 * scale < NUMBER_ROOM) power *= 10;
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n * scale >= NUMBER_ROOM) ?? power;
  const between =
    [step / 10, step / 5, step / 2].find((n) => Number.isInteger(n) && n * scale >= MARK_ROOM) ??
    step;
  const first = Math.ceil(-origin / scale / between);
  const last = Math.floor((length - origin) / scale / between);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    // Adding 0 turns -0 into 0.
    const at = (first + i) * between + 0;
    return { at, numbered: at % step === 0 };
  });
}

/** A line about 1 CSS pixel wide at `position`, on whole device pixels so that it is not blurred. */
export function crispLine(
  position: number,
  devicePixelRatio: number,
): { start: number; width: number } {
  const width = Math.max(1, Math.round(devicePixelRatio));
  const start = Math.round(position * devicePixelRatio) - Math.floor(width / 2);
  return { start: start / devicePixelRatio, width: width / devicePixelRatio };
}
