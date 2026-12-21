/** A rectangle in dashboard base pixels, as SimHub's `Left`/`Top`/`Width`/`Height`. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Per-side lengths, as `BorderLeft`/`BorderTop`/`BorderRight`/`BorderBottom` or `Padding*`. */
export interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
