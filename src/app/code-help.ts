// The formula editor's help while writing, as CodeMirror extensions: the suggestions, the reminder
// of the current argument and the entry of a hovered name.
import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionStatus,
  pickedCompletion,
  snippet,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { isolateHistory } from '@codemirror/commands';
import {
  Prec,
  StateEffect,
  StateField,
  type Annotation,
  type Extension,
  type TransactionSpec,
} from '@codemirror/state';
import {
  EditorView,
  hoverTooltip,
  keymap,
  showTooltip,
  tooltips,
  type Tooltip,
  type TooltipView,
} from '@codemirror/view';
import { enclosingCall } from '../formula/cursor-context';
import { formulaTokens, nameAt, type FormulaName } from './formula-tokens';
import { colourOffer, INSERT_COLOUR } from './insert-colour';
import { findReferenceItem, type Insertion, type ReferenceItem } from './reference-items';
import { expectedArgument, type Suggest, type Suggestion } from './suggestions';

/** Writes over `from` to `to` as one step of the text's undo. */
export function writeInsertion(
  view: EditorView,
  { kind, text }: Insertion,
  from: number,
  to: number,
  cursor: number | null,
  annotations: readonly Annotation<unknown>[],
): void {
  const dispatch = (spec: TransactionSpec) => {
    view.dispatch({
      ...spec,
      annotations: [isolateHistory.of('full'), ...annotations],
      scrollIntoView: true,
    });
  };
  if (kind === 'text') {
    dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + (cursor ?? text.length) },
    });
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
}

export interface Help {
  readonly items: readonly ReferenceItem[];
  readonly suggest: Suggest;
  /** Full names of the inputs the dashboard reads. */
  readonly used: ReadonlySet<string>;
  /** Whether the formula gives a colour. */
  readonly colourSetting: boolean;
  /** Picks a colour to write over `from` to `to`. */
  readonly insertColour: (view: EditorView, from: number, to: number) => void;
}

export interface Hovered {
  /** Where to show the entry. */
  readonly dom: HTMLElement;
  readonly item: ReferenceItem;
}

function accept({ insertion, from, to, cursor }: Suggestion) {
  return (view: EditorView, completion: Completion) => {
    writeInsertion(view, insertion, from, to, cursor, [pickedCompletion.of(completion)]);
  };
}

function suggestions(help: () => Help): Extension {
  const source = (context: CompletionContext): CompletionResult | null => {
    const { suggest, used, colourSetting, insertColour } = help();
    const written = context.state.doc.toString();
    const found = suggest(written, context.pos, context.explicit, used);
    const offer = colourOffer(
      written,
      context.pos,
      context.state.selection.main.to,
      context.explicit,
      colourSetting,
    );
    const range = found ?? offer;
    if (range === null) return null;
    const names: Completion[] = (found?.options ?? []).map((option) => ({
      label: option.label,
      detail: option.detail,
      apply: accept(option),
    }));
    const colours: Completion[] =
      offer === null
        ? []
        : [
            {
              label: INSERT_COLOUR,
              apply: (view: EditorView) => {
                closeCompletion(view);
                insertColour(view, offer.from, offer.to);
              },
            },
          ];
    return {
      from: range.from,
      to: range.to,
      // The order is the reference search's, the colour first where one belongs.
      filter: false,
      options: offer?.expected ? [...colours, ...names] : [...names, ...colours],
      // At once, so that Enter never meets a list that is behind the text.
      update: (_current, _from, _to, next) => source(next),
    };
  };
  return [
    autocompletion({
      override: [source],
      icons: false,
      activateOnTypingDelay: 0,
      interactionDelay: 0,
    }),
    // Ahead of the placeholders' Tab; with no list open the key passes on.
    Prec.highest(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
  ];
}

/** A text of the reference in plain DOM, with what it marks as code as code. */
function referenceText(parent: HTMLElement, text: string): void {
  text.split('`').forEach((part, i) => {
    if (i % 2 === 0) parent.append(part);
    else parent.appendChild(document.createElement('code')).textContent = part;
  });
}

function showArgument(dom: HTMLElement, view: EditorView, help: Help): void {
  const call = enclosingCall(view.state.doc.toString(), view.state.selection.main.head);
  const expected = call && expectedArgument(help.items, call.name, call.argument);
  if (!expected) return;
  const { entry, index, argument } = expected;
  const signature = document.createElement('div');
  signature.className = 'cm-argument-signature';
  signature.append(`${entry.name}(`);
  entry.arguments.forEach(({ name, optional, repeats }, i) => {
    if (i > 0) signature.append(', ');
    const written = repeats ? `${name}, …` : name;
    const part = document.createElement(i === index ? 'strong' : 'span');
    part.textContent = optional ? `[${written}]` : written;
    signature.append(part);
  });
  signature.append(')');
  const meaning = document.createElement('div');
  if (argument === null) {
    const further = entry.arguments.length > 0 ? 'further ' : '';
    meaning.textContent = `${entry.name} takes no ${further}argument.`;
  } else {
    const notes = [
      argument.kind,
      argument.optional ? 'optional' : '',
      argument.repeats ? 'can be repeated' : '',
    ].filter(Boolean);
    meaning.append(`${argument.name} (${notes.join(', ')}): `);
    referenceText(meaning, argument.meaning);
  }
  dom.replaceChildren(signature, meaning);
}

const setFocused = StateEffect.define<boolean>();

/** Above the line being typed while the cursor is in a known function's parentheses. */
function argumentReminder(help: () => Help): Extension {
  const create = (view: EditorView): TooltipView => {
    const dom = document.createElement('div');
    dom.className = 'cm-argument-help';
    dom.setAttribute('role', 'status');
    dom.setAttribute('aria-label', 'Argument help');
    showArgument(dom, view, help());
    return {
      dom,
      update: (update) => {
        if (update.docChanged || update.selectionSet) showArgument(dom, update.view, help());
      },
    };
  };
  const field = StateField.define<{ focused: boolean; tooltip: Tooltip | null }>({
    create: () => ({ focused: false, tooltip: null }),
    update(value, transaction) {
      let { focused } = value;
      for (const effect of transaction.effects) {
        if (effect.is(setFocused)) focused = effect.value;
      }
      if (focused === value.focused && !transaction.docChanged && !transaction.selection) {
        return value;
      }
      const { doc, selection } = transaction.state;
      const { head } = selection.main;
      const call = focused ? enclosingCall(doc.toString(), head) : null;
      if (call === null || expectedArgument(help().items, call.name, call.argument) === null) {
        return { focused, tooltip: null };
      }
      // On the line of the name, or the cursor's own: never below what is being typed.
      const pos = Math.max(call.from, doc.lineAt(head).from);
      return { focused, tooltip: { pos, above: true, strictSide: true, create } };
    },
    provide: (self) => showTooltip.from(self, (value) => value.tooltip),
  });
  return [field, EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing))];
}

/** The function or input whose name is under the pointer. */
function hoveredName(
  source: string,
  position: number,
  side: -1 | 1,
): { name: FormulaName; from: number; to: number } | null {
  const token = formulaTokens(source).find(
    ({ from, to }) =>
      (from < position || (from === position && side > 0)) &&
      (position < to || (position === to && side < 0)),
  );
  const name = token && nameAt(source, token.from);
  return token && name && (name.kind === 'function' || name.kind === 'input')
    ? { name, from: token.from, to: token.to }
    : null;
}

function hoverEntry(help: () => Help, onHover: (hovered: Hovered | null) => void): Extension {
  return hoverTooltip(
    (view, position, side) => {
      // The list has the room while it is open.
      if (completionStatus(view.state) !== null) return null;
      const found = hoveredName(view.state.doc.toString(), position, side);
      const item = found && findReferenceItem(help().items, found.name);
      if (!found || !item) return null;
      return {
        pos: found.from,
        end: found.to,
        above: true,
        create: () => {
          const dom = document.createElement('div');
          dom.className = 'cm-entry-help';
          dom.setAttribute('role', 'tooltip');
          return {
            dom,
            mount: () => {
              onHover({ dom, item });
            },
            destroy: () => {
              onHover(null);
            },
          };
        },
      };
    },
    { hoverTime: 500, hideOnChange: true },
  );
}

const theme = EditorView.theme({
  '.cm-tooltip': {
    backgroundColor: 'var(--mantine-color-dark-6)',
    border: '1px solid var(--mantine-color-dark-3)',
    borderRadius: 'var(--mantine-radius-sm)',
    color: 'var(--mantine-color-text)',
    fontFamily: 'var(--mantine-font-family)',
    fontSize: 'var(--mantine-font-size-xs)',
    zIndex: '250',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--mantine-font-family-monospace)',
    width: '420px',
    maxWidth: '90vw',
    maxHeight: '190px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '2px 8px', whiteSpace: 'normal' },
  '.cm-completionLabel': { display: 'block', overflowWrap: 'anywhere' },
  '.cm-completionDetail': {
    display: 'block',
    margin: '0',
    fontFamily: 'var(--mantine-font-family)',
    fontStyle: 'normal',
    opacity: '0.75',
  },
  '.cm-argument-help': { padding: '4px 8px', maxWidth: '420px' },
  '.cm-argument-signature': { fontFamily: 'var(--mantine-font-family-monospace)' },
  '.cm-argument-signature strong': {
    color: 'var(--mantine-color-yellow-4)',
    textDecoration: 'underline',
  },
  '.cm-entry-help': {
    width: '340px',
    maxWidth: '90vw',
    maxHeight: '320px',
    overflow: 'auto',
    paddingTop: '6px',
  },
});

/** `host` takes the tooltips out of the panels, which would cut them off. */
export function formulaHelp(
  host: HTMLElement,
  help: () => Help,
  onHover: (hovered: Hovered | null) => void,
): Extension {
  return [
    // Ahead of the reminder: where the two meet, the reminder moves out of the list's way.
    suggestions(help),
    argumentReminder(help),
    hoverEntry(help, onHover),
    tooltips({ parent: host }),
    theme,
  ];
}
