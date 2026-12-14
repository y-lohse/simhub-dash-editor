import type { Matrix } from './geometry';
import type { RenderContext } from './render-context';

/** A drawing call, with the state it was drawn in. */
export interface DrawCall {
  op: 'clearRect' | 'fillRect' | 'strokeRect' | 'fillText';
  args: (string | number)[];
  fillStyle: string;
  strokeStyle: string;
  globalAlpha: number;
  /** The `transform` calls in effect, outermost first. */
  transforms: Matrix[];
}

interface State {
  globalAlpha: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textBaseline: CanvasTextBaseline;
  transforms: Matrix[];
}

/** A test stand-in for a canvas context: records what is drawn instead of drawing it. */
export function recordingContext(): { ctx: RenderContext; calls: DrawCall[] } {
  const calls: DrawCall[] = [];
  const stack: State[] = [];
  let state: State = {
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '10px sans-serif',
    textBaseline: 'alphabetic',
    transforms: [],
  };
  const record = (op: DrawCall['op'], args: (string | number)[]) => {
    calls.push({
      op,
      args,
      fillStyle: state.fillStyle,
      strokeStyle: state.strokeStyle,
      globalAlpha: state.globalAlpha,
      transforms: state.transforms,
    });
  };
  const ctx: RenderContext = {
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(value) {
      state.globalAlpha = value;
    },
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(value) {
      if (typeof value !== 'string') throw new Error('Only colour strings are recorded');
      state.fillStyle = value;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(value) {
      if (typeof value !== 'string') throw new Error('Only colour strings are recorded');
      state.strokeStyle = value;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(value) {
      state.lineWidth = value;
    },
    get font() {
      return state.font;
    },
    set font(value) {
      state.font = value;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(value) {
      state.textBaseline = value;
    },
    save() {
      stack.push(state);
      state = { ...state };
    },
    restore() {
      state = stack.pop() ?? state;
    },
    transform(a, b, c, d, e, f) {
      state.transforms = [...state.transforms, { a, b, c, d, e, f }];
    },
    clearRect(x, y, w, h) {
      record('clearRect', [x, y, w, h]);
    },
    fillRect(x, y, w, h) {
      record('fillRect', [x, y, w, h]);
    },
    strokeRect(x, y, w, h) {
      record('strokeRect', [x, y, w, h]);
    },
    fillText(text, x, y) {
      record('fillText', [text, x, y]);
    },
    beginPath() {
      // Paths are not recorded.
    },
    rect() {
      // Paths are not recorded.
    },
    clip() {
      // Clipping is not recorded.
    },
  };
  return { ctx, calls };
}
