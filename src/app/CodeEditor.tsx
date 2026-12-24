// The formula text, in CodeMirror: docs/decisions/0010-code-editor.md.
import { defaultKeymap, history, historyKeymap, indentLess, insertTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Annotation, EditorState, type Range } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  keymap,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { formulaTokens, matchingParentheses } from './formula-tokens';
import { applyChanges, normaliseLineBreaks, type TextChange } from './line-breaks';

interface Props {
  /** The formula as the file holds it, with its own line breaks. */
  value: string;
  readOnly: boolean;
  label: string;
  onChange: (value: string) => void;
}

/** A replacement of the whole text from outside, which is not one of the user's changes. */
const fromOutside = Annotation.define<boolean>();

function decorations(view: EditorView): DecorationSet {
  const source = view.state.doc.toString();
  const marks: Range<Decoration>[] = formulaTokens(source).map(({ from, to, kind }) =>
    Decoration.mark({ class: `cm-formula-${kind}` }).range(from, to),
  );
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
    '.cm-formula-match': {
      backgroundColor: 'var(--mantine-color-dark-4)',
      outline: '1px solid var(--mantine-color-dark-1)',
    },
  },
  { dark: true },
);

export function CodeEditor({ value, readOnly, label, onChange }: Props) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // `text` is what the editor shows, with the file's line breaks; `start` is the last text given
  // from outside, which undoing back to it must give again exactly.
  const held = useRef({ text: value, start: value });
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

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
        update.state.doc.toString() === normaliseLineBreaks(start)
          ? start
          : applyChanges(text, changes);
      held.current.text = next;
      // At once: a `value` behind the next key press would replace what was typed.
      flushSync(() => {
        changed.current(next);
      });
    });
    const doc = normaliseLineBreaks(held.current.text);
    const created = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          history(),
          drawSelection(),
          keymap.of([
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
          theme,
          listener,
        ],
      }),
    });
    created.focus();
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
      changes: { from: 0, to: editor.state.doc.length, insert: normaliseLineBreaks(value) },
      annotations: fromOutside.of(true),
    });
  }, [value]);

  return <div ref={parent} style={{ height: '100%' }} />;
}
