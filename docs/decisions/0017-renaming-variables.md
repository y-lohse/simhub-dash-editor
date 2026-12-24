# 0017 — Renaming a dashboard variable

**Context.** Formulas name a variable in their text, so a new name has to be written into them (#198). Decision 0002 says the rest of the file stays as it is.

**Decision.**

- **Through the parser** (`src/formula/variable-reads.ts`): only the name inside `[variable.…]` and inside a literal `prop('variable.…')` is replaced; every other character of the formula stays. A text that merely looks like a read (`'[variable.X]'`) is a text.
- **Every formula of the variable's file**, found as any object with a text `Expression`: bindings of items, their sub-objects and containers, screens, variables, passed values, bindings of an unknown `Mode`, and the raw JSON of unsupported items. A list of the places we model would miss the last two, and whatever is modelled next.
- **This writes into unsupported items' JSON,** which decision 0005 otherwise leaves alone. SimHub computes those formulas too, so leaving them would break them without a word.
- **A widget file's variable** also renames what every `WidgetItem` naming the file passes under the old name, in every file. An item that already passed the new name is named in a message, as only the first of the two counts.
- **Left alone and named in a message:** formulas in JavaScript (or an unknown `Interpreter`) and formulas with a syntax error whose text holds `variable.` with the old name or before a quote; and formulas with a `prop` call whose name is computed and could be the variable's.
- **A duplicate name** (only an imported file has one): renaming any but the first of it rewrites nothing, as no formula reads it.
- **A rewritten formula is not a changed one.** It remembers the formula it was (a symbol key, never exported), so that a "Compute only once" result stays.

**Consequences.** `changed()` and the other time-based functions remember by their argument's text or place in the formula, so in a formula the rename rewrites they can start over, as after any edit of its text.

**Rejected.**

- Text search and replace: it rewrites texts, and names that only start the same.
- Writing the formula out again from its parsed form: spacing, line breaks and spelling would be lost.
- Renaming the reads inside JavaScript: the editor does not read it (decision 0004).
