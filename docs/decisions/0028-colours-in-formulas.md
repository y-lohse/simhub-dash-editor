# 0028 — Colours in formulas

**Context.** A formula writes colours as text. The editor shows a swatch beside each, with a picker. NCalc has no colour type, so which texts are colours is the editor's reading.

**Decision.**

- **A text starting with `#` that the colour reader takes is a colour**, except where it is compared, is the input name of `prop`, or is the pattern of `format` (`'#000'` is a number format there).
- **A colour's name is one only where a colour belongs**: a colour argument, or the result of a formula on a colour property. A result is followed through parentheses, `if`, `? :` and `isnull` with a fallback.
- **The text is read piece by piece** (`src/formula/colour-literals.ts`), so the swatches stay while it does not parse.
- **A read-only formula has no swatches.** JavaScript writes colours in its own ways, comments included.
- **Picking writes in the old text's way**: its number of digits, more only when the colour needs them, and its case.
- **One use of the picker is one undo step**, in the text and in the app, apart from what was typed before and after. Taking it back puts back the editor's earlier state, so that redo does not bring it back.
- **The swatches are buttons in the text.** The cursor passes them; Alt+Enter opens the one at the cursor, and Esc then Tab reaches them.

**Rejected.**

- Following the parse tree: every swatch of a name would vanish while anything else is half typed.
- Writing only when the picker closes: the text would not show what the canvas does.
- Undoing on Esc with the text's undo: redo would bring the cancelled colour back.
- A tab stop for every swatch before the text: Tab writes a tab in the text.
