// Not the whole `CanvasRenderingContext2D`: the test canvas (`@napi-rs/canvas`) lacks methods the
// renderer never uses, such as `drawFocusIfNeeded`, so its context would not type-check as one.
/** The part of the canvas 2D API the renderer uses. */
export type RenderContext = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'transform'
  | 'clearRect'
  | 'fillRect'
  | 'strokeRect'
  | 'fillText'
  | 'measureText'
  | 'beginPath'
  | 'rect'
  | 'clip'
  | 'moveTo'
  | 'lineTo'
  | 'ellipse'
  | 'closePath'
  | 'fill'
  | 'globalAlpha'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'font'
  | 'textBaseline'
  | 'textAlign'
>;
