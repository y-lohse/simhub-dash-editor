# 0033 — Colour scale

**Context.** SimHub can read a colour setting's formula as a number on a scale of two or three colours (`Mode` 4) instead of as a colour.

**Decision.**

- **A choice in the formula editor**, for colour settings only: "Formula gives a colour" or "Colour scale". The formula text is the same in both. The scale's fields stand above the text, across the whole editor, which grows to hold them.
- **The strip is sampled from the function that colours the canvas** (`src/live/convert-result.ts`), so the two cannot differ: values out of order show as they are computed, and a scale that gives no colour shows none.
- **A new scale is complete**, over a range that holds the current result (docs/format/simhub-item-model.md, "Colour scale"), or 0 to 100 without one, as in the empty editor of a new formula (0046), where choosing the scale writes it.
- **A scale of a formula that cannot be changed is shown, not changed**; such a formula without a scale offers none.
- **A scale is not removed with its text.** A formula added and emptied again leaves nothing behind, unless it has a scale.

**Rejected.**

- Fields beside the text, with the result and the reference: that column is too narrow for a colour and a value.
- A strip computed from the stops as a CSS gradient: a second reading of the scale.
- Changing the formula text on switching: the owner's agreed behaviour is that it stays.
