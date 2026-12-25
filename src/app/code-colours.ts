// The swatch beside each colour of the formula editor's text.
import { Prec, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, WidgetType } from '@codemirror/view';
import { colourLiterals, type ColourLiteral } from '../formula/colour-literals';
import { lexemes } from '../formula/cursor-context';
import type { ArgbColor } from '../formula/color-text';
import { pickStep, type OpenPicker } from './colour-picking';
import { fromOutside, typingPaused } from './code-problems';

interface Colours {
  readonly literals: readonly ColourLiteral[];
  /** Whether the text was typed in with no pause since. */
  readonly typing: boolean;
}

const css = ({ a, r, g, b }: ArgbColor) =>
  `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(a / 255)})`;

/**
 * The colours to show while the cursor is inside a text being typed: a swatch already there stays,
 * with the last colour it had, and a new one waits for a pause, so that none flickers.
 */
function whileTyping(
  state: EditorState,
  now: readonly ColourLiteral[],
  before: readonly ColourLiteral[],
): readonly ColourLiteral[] {
  const source = state.doc.toString();
  const cursor = state.selection.main.head;
  const inside = lexemes(source).find(
    ({ kind, from, to, closed }) =>
      kind === 'text' && from < cursor && (cursor < to || (cursor === to && !closed)),
  );
  if (inside === undefined) return now;
  const others = now.filter((literal) => literal.from !== inside.from);
  const old = before.find((literal) => literal.from === inside.from);
  if (old === undefined) return others;
  const kept = now.find((literal) => literal.from === inside.from) ?? old;
  return [...others, kept].sort((a, b) => a.from - b.from);
}

/** The colours that have a swatch. */
export function coloursField(colourSetting: boolean) {
  const read = (state: EditorState) => colourLiterals(state.doc.toString(), colourSetting);
  return StateField.define<Colours>({
    create: (state) => ({ literals: read(state), typing: false }),
    update(value, transaction) {
      const paused = transaction.effects.some((effect) => effect.is(typingPaused));
      if (!transaction.docChanged) {
        return paused && value.typing
          ? { literals: read(transaction.state), typing: false }
          : value;
      }
      const typing =
        !transaction.annotation(fromOutside) &&
        transaction.annotation(pickStep) === undefined &&
        (transaction.isUserEvent('input') || transaction.isUserEvent('delete'));
      const literals = read(transaction.state);
      if (!typing) return { literals, typing };
      const before = value.literals.map((literal) => ({
        ...literal,
        from: transaction.changes.mapPos(literal.from, 1),
      }));
      return { literals: whileTyping(transaction.state, literals, before), typing };
    },
  });
}

class Swatch extends WidgetType {
  constructor(
    readonly color: string,
    readonly label: string,
    readonly open: (swatch: HTMLButtonElement) => void,
    readonly isOpen: (swatch: HTMLButtonElement) => boolean,
  ) {
    super();
  }
  override eq(other: Swatch) {
    return other.color === this.color && other.label === this.label;
  }
  toDOM() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cm-colour-swatch';
    button.setAttribute('aria-label', this.label);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-keyshortcuts', 'Alt+Enter');
    button.title = 'Pick colour (Alt+Enter)';
    button.style.setProperty('--swatch', this.color);
    // A press on the swatch whose picker is open closes it, and opens none.
    let closing = false;
    button.addEventListener('mousedown', (event) => {
      // The cursor stays where it is.
      event.preventDefault();
      closing = this.isOpen(button);
    });
    button.addEventListener('click', () => {
      if (!closing) this.open(button);
      closing = false;
    });
    return button;
  }
}

const theme = EditorView.theme({
  '.cm-colour-swatch': {
    display: 'inline-block',
    width: '0.85em',
    height: '0.85em',
    marginRight: '0.25em',
    padding: '0',
    border: '1px solid var(--mantine-color-dark-1)',
    borderRadius: '2px',
    cursor: 'pointer',
    // The squares show through a colour with transparency.
    backgroundImage:
      'linear-gradient(var(--swatch), var(--swatch)), conic-gradient(#888 25%, #fff 0 50%, #888 0 75%, #fff 0)',
    backgroundSize: '100% 100%, 0.5em 0.5em',
  },
});

export function formulaColours(colourSetting: boolean, picker: OpenPicker): Extension {
  const field = coloursField(colourSetting);
  const openAt = (view: EditorView, from: number, anchor: DOMRect) => {
    const literal = view.state.field(field).literals.find((one) => one.from === from);
    // A swatch kept while its text is typed may stand by what is no colour.
    const now = colourLiterals(view.state.doc.toString(), colourSetting);
    if (literal === undefined || !now.some((one) => one.from === from)) return false;
    picker.open(view, {
      from: from + 1,
      to: literal.to - 1,
      written: literal.written,
      anchor,
    });
    return true;
  };
  return [
    field,
    EditorView.decorations.compute([field], (state) =>
      Decoration.set(
        state.field(field).literals.map(({ from, written, color }) => {
          const line = state.doc.lines > 1 ? `, line ${String(state.doc.lineAt(from).number)}` : '';
          const widget = new Swatch(
            css(color),
            `Pick colour ${written}${line}`,
            (button) => {
              const view = EditorView.findFromDOM(button);
              if (view) openAt(view, view.posAtDOM(button), button.getBoundingClientRect());
            },
            (button) => {
              const view = EditorView.findFromDOM(button);
              return view !== null && picker.isOpenAt(view.posAtDOM(button) + 1);
            },
          );
          return Decoration.widget({ widget, side: 1 }).range(from);
        }),
      ),
    ),
    Prec.high(
      keymap.of([
        {
          key: 'Alt-Enter',
          run: (view) => {
            const head = view.state.selection.main.head;
            const found = view.state
              .field(field)
              .literals.find((one) => one.from <= head && head <= one.to);
            const at = found && view.coordsAtPos(found.from);
            if (!found || !at) return false;
            return openAt(view, found.from, new DOMRect(at.left, at.top, 1, at.bottom - at.top));
          },
        },
      ]),
    ),
    theme,
  ];
}
