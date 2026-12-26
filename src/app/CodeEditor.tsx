// The formula text, in CodeMirror: docs/decisions/0012-code-editor.md.
import { defaultKeymap, history, historyKeymap, indentLess, insertTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorState, type Range } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  keymap,
  repositionTooltips,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { formulaColours } from './code-colours';
import { formulaHelp, writeInsertion, type Help, type Hovered } from './code-help';
import {
  formulaProblems,
  fromOutside,
  markTitle,
  setProblemContext,
  shownMarks,
  type ProblemContext,
} from './code-problems';
import { pickStep, useColourPicking, type PickTarget } from './colour-picking';
import { editorOffset, placeAt, type ComputingFailure } from './editor-problems';
import type { ListedMark } from './MarkList';
import { FormulaColourPicker } from './FormulaColourPicker';
import { formulaTokens, matchingParentheses, nameAt, type FormulaName } from './formula-tokens';
import type { Gesture } from './history';
import { applyChanges, textareaText, type TextChange } from './line-endings';
import { ReferenceDetails } from './ReferenceEntry';
import type { Insertion, ReferenceItem } from './reference-items';
import { suggester } from './suggestions';
import type { SetValues } from './test-values';

export interface CodeEditorHandle {
  /** Writes at the cursor or over the selection, as one step of the text's undo. */
  readonly insert: (insertion: Insertion) => void;
  /** Selects a marked place and takes the focus. */
  readonly select: (mark: ListedMark) => void;
}

interface Props {
  /** The formula as the file holds it, with its own line breaks. */
  value: string;
  readOnly: boolean;
  /** Whether the cursor goes into the editor as it appears. */
  autoFocus: boolean;
  label: string;
  /** `gesture` for what the colour picker writes: all of one use is a step of its own. */
  onChange: (value: string, gesture?: Gesture) => void;
  /** Whether the formula gives a colour. */
  colourSetting: boolean;
  /** A name was asked about, with F1 or Cmd/Ctrl + click. */
  onLookUp: (name: FormulaName) => void;
  /** What the suggestions and tips are made of. */
  items: readonly ReferenceItem[];
  /** Full names of the inputs the dashboard reads. */
  used: ReadonlySet<string>;
  values: SetValues;
  /** The names the formula can read as `[variable.…]`. */
  variableNames: readonly string[];
  failure: ComputingFailure | null;
  /** A place of `value` to select; each new object asks again. */
  reveal: { readonly position: number } | null;
  /** What is marked, each time that changes. */
  onMarks: (marks: readonly ListedMark[]) => void;
  /** The id of where the marks are written out. */
  describedBy: string;
  ref: Ref<CodeEditorHandle>;
}

function listedMarks(state: EditorState): ListedMark[] {
  return shownMarks(state).map((mark): ListedMark => {
    const { from, to, severity, message } = mark;
    const line = state.doc.lines > 1 ? `, line ${String(state.doc.lineAt(from).number)}` : '';
    return { from, to, severity, text: `${markTitle(mark)}${line}: ${message}` };
  });
}

function select(view: EditorView, { from, to }: { from: number; to: number }): void {
  view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
  view.focus();
}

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

export function CodeEditor({
  value,
  readOnly,
  autoFocus,
  label,
  onChange,
  colourSetting,
  onLookUp,
  items,
  used,
  values,
  variableNames,
  failure,
  reveal,
  onMarks,
  describedBy,
  ref,
}: Props) {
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
    report.current = onMarks;
  }, [onChange, onLookUp, onMarks]);
  const context = useRef<ProblemContext>({ variables: variableNames, failure });
  const picking = useColourPicking((editor) => {
    const { state } = editor;
    const saved = { ...held.current };
    return (gesture) => {
      held.current = { ...saved };
      // The very state, so that neither undo nor redo knows of what was picked.
      editor.setState(state);
      flushSync(() => {
        changed.current(saved.text, gesture);
      });
      editor.dispatch({ effects: setProblemContext.of(context.current) });
    };
  });
  const { open, isOpenAt, drop } = picking;
  const suggest = useMemo(() => suggester(items), [items]);
  const insertColour = useCallback(
    (editor: EditorView, from: number, to: number) => {
      const at = editor.coordsAtPos(from);
      if (at === null) return;
      const anchor = new DOMRect(at.left, at.top, 1, at.bottom - at.top);
      const target: PickTarget = { from, to, written: null, anchor };
      open(editor, target);
    },
    [open],
  );
  const help = useRef<Help>({ items, suggest, used, colourSetting, insertColour });
  useLayoutEffect(() => {
    help.current = { items, suggest, used, colourSetting, insertColour };
  }, [items, suggest, used, colourSetting, insertColour]);
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const marked = useRef('[]');
  const report = useRef(onMarks);
  // The entry is rendered after the tooltip was placed, which its size decides.
  useLayoutEffect(() => {
    if (hovered !== null && view.current !== null) repositionTooltips(view.current);
  }, [hovered]);
  useImperativeHandle(
    ref,
    () => ({
      insert: (insertion) => {
        const editor = view.current;
        if (editor === null || editor.state.readOnly) return;
        const { from, to } = editor.state.selection.main;
        writeInsertion(editor, insertion, from, to, null, []);
        editor.focus();
      },
      select: (mark) => {
        if (view.current !== null) select(view.current, mark);
      },
    }),
    [],
  );

  // Changed in place: a formula switched to a colour scale keeps its cursor, undo and focus.
  const colourPart = useMemo(() => new Compartment(), []);
  const colours = useMemo(
    () => (readOnly ? [] : formulaColours(colourSetting, { open, isOpenAt })),
    [readOnly, colourSetting, open, isOpenAt],
  );
  const shownColours = useRef(colours);
  useLayoutEffect(() => {
    shownColours.current = colours;
    view.current?.dispatch({ effects: colourPart.reconfigure(colours) });
  }, [colourPart, colours]);

  useLayoutEffect(() => {
    if (parent.current === null) return;
    const listener = EditorView.updateListener.of((update) => {
      if (!readOnly) {
        const next = listedMarks(update.state);
        const written = JSON.stringify(next);
        if (written !== marked.current) {
          marked.current = written;
          report.current(next);
        }
      }
      if (!update.docChanged || update.transactions.some((one) => one.annotation(fromOutside))) {
        return;
      }
      const changes: TextChange[] = [];
      update.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
        changes.push({ from, to, insert: inserted.toString() });
      });
      const step = update.transactions
        .map((one) => one.annotation(pickStep))
        .find((one) => one !== undefined);
      // Another change than the picker's: what it was writing over may have moved.
      if (step === undefined) drop();
      const { text, start } = held.current;
      const next =
        update.state.doc.toString() === textareaText(start) ? start : applyChanges(text, changes);
      held.current.text = next;
      // At once: a `value` behind the next key press would replace what was typed.
      flushSync(() => {
        changed.current(next, step?.gesture);
      });
    });
    const doc = textareaText(held.current.text);
    // Absolute and without a height: it takes no room and makes no stacking context.
    const host = document.body.appendChild(document.createElement('div'));
    host.style.cssText = 'position: absolute; top: 0; left: 0; width: 0; height: 0';
    const created = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [
          history({
            joinToEvent: (transaction, adjacent) =>
              adjacent || transaction.annotation(pickStep)?.continues === true,
          }),
          // Nothing helps to write what cannot be written.
          readOnly ? [] : formulaHelp(host, () => help.current, setHovered),
          readOnly ? [] : formulaProblems,
          colourPart.of(shownColours.current),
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
            'aria-describedby': describedBy,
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
      drop();
      created.destroy();
      host.remove();
      view.current = null;
    };
  }, [readOnly, label, describedBy, colourPart, open, isOpenAt, drop]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (editor === null || value === held.current.text) return;
    drop();
    held.current = { text: value, start: value };
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: textareaText(value) },
      annotations: fromOutside.of(true),
    });
  }, [value, drop]);

  // After the text is in: a failure belongs to one text.
  useLayoutEffect(() => {
    if (readOnly) return;
    context.current = { variables: variableNames, failure };
    view.current?.dispatch({ effects: setProblemContext.of(context.current) });
  }, [readOnly, variableNames, failure]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (editor === null || reveal === null) return;
    const at = editorOffset(held.current.text, reveal.position);
    const shown = readOnly ? [] : shownMarks(editor.state);
    select(editor, placeAt(shown, at));
  }, [readOnly, reveal]);

  return (
    <>
      <div ref={parent} style={{ height: '100%' }} />
      {picking.shown !== null && (
        <FormulaColourPicker
          shown={picking.shown}
          onPick={picking.pick}
          onEnd={(keep, toText) => {
            picking.end(keep);
            if (toText) view.current?.focus();
          }}
        />
      )}
      {hovered !== null &&
        createPortal(<ReferenceDetails item={hovered.item} values={values} />, hovered.dom)}
    </>
  );
}
