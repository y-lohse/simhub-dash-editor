# 0046 — A setting with a formula in the panel

**Context.** In live mode a setting with a formula was a card with the formula's text, its result, the result's type and what the setting got instead, and a new formula started as a copy of the written value. The owner wanted one line per setting, and no formula left behind by opening the editor and closing it (#314).

**Decision.**

- **One row, as for any setting:** its name, a read-only field with what the setting gets now, written as the setting's own field writes it, and ƒ. When that differs from the formula's result, only what the setting gets is shown; the formula editor has the formula, the result and its type.
- **A failure is a red border**, with the reason in the tooltip and the field's description, and the value the setting keeps in the field.
- **A value the widget fills in itself,** as the item passes none, has the same row, dimmed, and the tooltip says so. The field of a formula on an item type the editor does not support is empty, as nothing is computed, and its tooltip says that.
- **A new formula starts empty** and nothing is written until something is typed, or a colour scale is chosen. ƒ on the open formula closes it.

**Rejected.**

- A line under the field for the result or the reason: the rows would move while values change.
- Starting from a copy of the written value: opening and closing the editor then changed the file.
