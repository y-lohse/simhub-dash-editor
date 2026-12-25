// The marks of the formula's problems in CodeMirror: underlines, their messages under the pointer,
// and the pause before what is being typed is marked.
import {
  Annotation,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  WidgetType,
  type ViewUpdate,
} from '@codemirror/view';
import { completionStatus } from '@codemirror/autocomplete';
import type { FormulaMark } from '../formula/check-formula';
import { editorMarks, waitsForPause, type ComputingFailure } from './editor-problems';

/** A replacement of the whole text from outside, which is not one of the user's changes. */
export const fromOutside = Annotation.define<boolean>();

export const TYPING_PAUSE_MS = 600;

export interface ProblemContext {
  /** The names a formula can read as `[variable.…]`. */
  readonly variables: readonly string[];
  readonly failure: ComputingFailure | null;
}

export const setProblemContext = StateEffect.define<ProblemContext>();
export const typingPaused = StateEffect.define();

interface Problems {
  readonly context: ProblemContext;
  readonly marks: readonly FormulaMark[];
  /** Whether the text was changed with no pause since. */
  readonly typing: boolean;
}

const field = StateField.define<Problems>({
  create: (state) => {
    const context = { variables: [], failure: null };
    return { context, marks: editorMarks(state.doc.toString(), [], null), typing: false };
  },
  update(value, transaction) {
    let { context, typing } = value;
    for (const effect of transaction.effects) {
      if (effect.is(setProblemContext)) context = effect.value;
      if (effect.is(typingPaused)) typing = false;
    }
    if (transaction.docChanged) typing = !transaction.annotation(fromOutside);
    if (context === value.context && !transaction.docChanged) {
      return typing === value.typing ? value : { ...value, typing };
    }
    const marks = editorMarks(transaction.state.doc.toString(), context.variables, context.failure);
    return { context, marks, typing };
  },
});

/** The marks to show now. */
export function shownMarks(state: EditorState): readonly FormulaMark[] {
  const { marks, typing } = state.field(field);
  const cursor = state.selection.main.head;
  return typing ? marks.filter((mark) => !waitsForPause(mark, cursor)) : marks;
}

export const markTitle = ({ severity }: FormulaMark): string =>
  severity === 'error' ? 'Error' : 'Hint';

/** A place without a character, such as the end of the text. */
class Gap extends WidgetType {
  constructor(readonly severity: FormulaMark['severity']) {
    super();
  }
  override eq(other: Gap) {
    return other.severity === this.severity;
  }
  toDOM() {
    const dom = document.createElement('span');
    dom.className = `cm-formula-gap cm-formula-${this.severity}`;
    dom.textContent = '\u00a0';
    dom.setAttribute('aria-hidden', 'true');
    return dom;
  }
}

function decorations(state: EditorState) {
  return Decoration.set(
    shownMarks(state).map(({ severity, from, to }) =>
      from === to
        ? Decoration.widget({ widget: new Gap(severity), side: 1 }).range(from)
        : Decoration.mark({ class: `cm-formula-${severity}` }).range(from, to),
    ),
    true,
  );
}

const pause = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | undefined;
    constructor(readonly view: EditorView) {}
    update(update: ViewUpdate) {
      if (!update.docChanged) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.view.dispatch({ effects: typingPaused.of(null) });
      }, TYPING_PAUSE_MS);
    }
    destroy() {
      clearTimeout(this.timer);
    }
  },
);

const messages = hoverTooltip(
  (view, position, side) => {
    // The list has the room while it is open.
    if (completionStatus(view.state) !== null) return null;
    const found = shownMarks(view.state).filter(
      ({ from, to }) =>
        (from < position || (from === position && side > 0)) &&
        (position < to || (position === to && side < 0)),
    );
    const [first] = found;
    if (first === undefined) return null;
    return {
      pos: first.from,
      end: first.to,
      above: true,
      create: () => {
        const dom = document.createElement('div');
        dom.className = 'cm-problem-help';
        dom.setAttribute('role', 'tooltip');
        for (const mark of found) {
          const line = dom.appendChild(document.createElement('div'));
          line.textContent = `${markTitle(mark)}: ${mark.message}`;
        }
        return { dom };
      },
    };
  },
  { hoverTime: 300, hideOnChange: true },
);

const theme = EditorView.theme({
  '.cm-formula-error': { textDecoration: 'underline wavy var(--mantine-color-red-5) 1.5px' },
  '.cm-formula-hint': { textDecoration: 'underline dotted var(--mantine-color-cyan-3) 2px' },
  '.cm-formula-error, .cm-formula-hint': { textUnderlineOffset: '3px' },
  // Spaces and tabs inside a mark are underlined too.
  '.cm-formula-gap': { whiteSpace: 'pre' },
  '.cm-problem-help': { padding: '4px 8px', maxWidth: '420px' },
});

export const formulaProblems: Extension = [
  field,
  // Around the colours of the tokens, so that one underline runs over them all.
  Prec.lowest(EditorView.decorations.compute([field, 'selection'], decorations)),
  EditorView.contentAttributes.compute([field, 'selection'], (state) => ({
    'aria-invalid': String(shownMarks(state).some((mark) => mark.severity === 'error')),
  })),
  pause,
  messages,
  theme,
];
