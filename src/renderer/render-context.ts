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
  | 'createLinearGradient'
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
  | 'stroke'
  | 'globalAlpha'
  | 'globalCompositeOperation'
  | 'filter'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'font'
  | 'textBaseline'
  | 'textAlign'
  | 'shadowColor'
  | 'shadowBlur'
  | 'shadowOffsetX'
  | 'shadowOffsetY'
> & {
  getTransform(): Pick<DOMMatrixReadOnly, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>;
};

// Generic because the browser draws `ImageBitmap`s and the test canvas only its own image type;
// neither context's `drawImage` accepts the other's images.
/** Drawing a decoded image (see images.ts) stretched to a rectangle. */
export interface ImageDrawing<Bitmap> {
  drawImage(image: Bitmap, dx: number, dy: number, dw: number, dh: number): void;
}
