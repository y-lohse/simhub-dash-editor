// The formula text, in CodeMirror: docs/decisions/0012-code-editor.md.
import { snippet } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  insertTab,
  isolateHistory,
} from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Annotation, EditorState, type Range, type TransactionSpec } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  keymap,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { formulaTokens, matchingParentheses, nameAt, type FormulaName } from './formula-tokens';
import { applyChanges, textareaText, type TextChange } from './line-endings';
import type { Insertion } from './reference-items';

export interface CodeEditorHandle {
  /** Writes at the cursor or over the selection, as one step of the text's undo. */
  readonly insert: (insertion: Insertion) => void;
}

interface Props {
  /** The formula as the file holds it, with its own line breaks. */
  value: string;
  readOnly: boolean;
  /** Whether the cursor goes into the editor as it appears. */
  autoFocus: boolean;
  label: string;
  onChange: (value: string) => void;
  /** A name was asked about, with F1 or Cmd/Ctrl + click. */
  onLookUp: (name: FormulaName) => void;
  ref: Ref<CodeEditorHandle>;
}

/** A replacement of the whole text from outside, which is not one of the user's changes. */
const fromOutside = Annotation.define<boolean>();

function decorations(view: EditorView): DecorationSet {
  const source = view.state.doc.toString();
  const marks: Range<Decoration>[] = formulaTokens(source).map(({ from, to, kind }) =>
    Decoration.mark({ class: `cm-formula-${kind}` }).range(from, to),
  );
  for (const { from, to } of formulaTokens(source)) {
    if (nameAt(source, from) !== null && nameAt(source, to - 1) !== null) {
      marks.push(Decoration.mark({ class: 'cm-formula-name' }).range(from, to));
    }
  }
  const { main } = view.state.selection;
  const pair = main.empty ? matchingParentheses(source, main.head) : null;
  for (const at of pair ?? []) {
    marks.push(Decoration.mark({ class: 'cm-formula-match' }).range(at, at + 1));
  }
  return Decoration.set(marks, true);
}

const colouring = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) this.decorations = decorations(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** Marks the editor while Cmd or Ctrl is held, when a click on a name looks it up. */
const lookUpKeys = ViewPlugin.fromClass(
  class {
    readonly show = (event: KeyboardEvent | MouseEvent) => {
      this.view.dom.toggleAttribute('data-look-up', event.ctrlKey || event.metaKey);
    };
    readonly hide = () => {
      this.view.dom.removeAttribute('data-look-up');
    };
    constructor(readonly view: EditorView) {
      window.addEventListener('keydown', this.show, true);
      window.addEventListener('keyup', this.show, true);
      // A key pressed or released while another window had the focus.
      view.dom.addEventListener('mousemove', this.show);
      window.addEventListener('blur', this.hide);
    }
    destroy() {
      window.removeEventListener('keydown', this.show, true);
      window.removeEventListener('keyup', this.show, true);
      this.view.dom.removeEventListener('mousemove', this.show);
      window.removeEventListener('blur', this.hide);
    }
  },
);

const colour = (name: string) => ({ color: `var(--mantine-color-${name})` });

const theme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: 'var(--mantine-font-size-sm)' },
    '.cm-scroller': { fontFamily: 'var(--mantine-font-family-monospace)' },
    '.cm-content': { caretColor: 'var(--mantine-color-text)' },
    '.cm-cursor': { borderLeftColor: 'var(--mantine-color-text)' },
    '.cm-formula-function': colour('yellow-4'),
    '.cm-formula-input': colour('blue-4'),
    '.cm-formula-text': colour('green-4'),
    '.cm-formula-number, .cm-formula-date': colour('orange-4'),
    '.cm-formula-boolean, .cm-formula-keyword': colour('grape-4'),
    '&[data-look-up] .cm-formula-name:hover': { cursor: 'pointer', textDecoration: 'underline' },
    '.cm-formula-match': {
      backgroundColor: 'var(--mantine-color-dark-4)',
      outline: '1px solid var(--mantine-color-dark-1)',
    },
  },
  { dark: true },
);

/** Looks up the name at `position`; false when there is none. */
function lookUp(view: EditorView, position: number, found: (name: FormulaName) => void): boolean {
  const name = nameAt(view.state.doc.toString(), position);
  if (name !== null) found(name);
  return name !== null;
}

function insert(view: EditorView, { kind, text }: Insertion): void {
  const { from, to } = view.state.selection.main;
  const dispatch = (spec: TransactionSpec) => {
    view.dispatch({ ...spec, annotations: isolateHistory.of('full'), scrollIntoView: true });
  };
  if (kind === 'text') {
    dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
  } else {
    snippet(text)(
      {
        state: view.state,
        dispatch: ({ changes, selection, effects }) => {
          dispatch({ changes, ...(selection && { selection }), effects });
        },
      },
      null,
      from,
      to,
    );
  }
  view.focus();
}

export function CodeEditor({ value, readOnly, autoFocus, label, onChange, onLookUp, ref }: Props) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const focusFirst = useRef(autoFocus);
  // `text` is what the editor shows, with the file's line breaks; `start` is the last text given
  // from outside, which undoing back to it must give again exactly.
  const held = useRef({ text: value, start: value });
  const changed = useRef(onChange);
  const lookedUp = useRef(onLookUp);
  useEffect(() => {
    changed.current = onChange;
    lookedUp.current = onLookUp;
  }, [onChange, onLookUp]);
  useImperativeHandle(
    ref,
    () => ({
      insert: (insertion) => {
        const editor = view.current;
        if (editor !== null && !editor.state.readOnly) insert(editor, insertion);
      },
    }),
    [],
  );

  useLayoutEffect(() => {
    if (parent.current === null) return;
    const listener = EditorView.updateListener.of((update) => {
      if (!update.docChanged || update.transactions.some((one) => one.annotation(fromOutside))) {
        return;
      }
      const changes: TextChange[] = [];
      update.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
        changes.push({ from, to, insert: inserted.toString() });
      });
      const { text, start } = held.current;
      const next =
        update.state.doc.toString() === textareaText(start) ? start : applyChanges(text, changes);
      held.current.text = next;
      // At once: a `value` behind the next key press would replace what was typed.
      flushSync(() => {
        changed.current(next);
      });
    });
    const doc = textareaText(held.current.text);
    const created = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          history(),
          drawSelection(),
          EditorView.domEventHandlers({
            mousedown: (event, editor) => {
              if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return false;
              // On the name's own text: a click past the end of a line is nearest to it too.
              const name =
                event.target instanceof Element && event.target.closest('.cm-formula-name');
              const position = editor.posAtCoords({ x: event.clientX, y: event.clientY });
              if (!name || position === null) return false;
              const found = lookUp(editor, position, (one) => {
                lookedUp.current(one);
              });
              // The cursor stays where it is.
              if (found) event.preventDefault();
              return found;
            },
          }),
          keymap.of([
            {
              key: 'F1',
              run: (editor) => {
                lookUp(editor, editor.state.selection.main.head, (one) => {
                  lookedUp.current(one);
                });
                return true;
              },
            },
            { key: 'Tab', run: insertTab, shift: indentLess },
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          EditorView.lineWrapping,
          // Indentation is written with tabs, as SimHub's formulas are.
          indentUnit.of('\t'),
          EditorState.tabSize.of(2),
          EditorState.readOnly.of(readOnly),
          EditorView.contentAttributes.of({
            'aria-label': label,
            'aria-readonly': String(readOnly),
            spellcheck: 'false',
          }),
          colouring,
          lookUpKeys,
          theme,
          listener,
        ],
      }),
    });
    if (focusFirst.current) created.focus();
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, [readOnly, label]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (editor === null || value === held.current.text) return;
    held.current = { text: value, start: value };
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: textareaText(value) },
      annotations: fromOutside.of(true),
    });
  }, [value]);

  return <div ref={parent} style={{ height: '100%' }} />;
}
