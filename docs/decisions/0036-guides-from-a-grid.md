# 0036 — Guides from a grid

**Context.** A regular layout needs many guides at once (#167). The owner decided on a small dialog that takes columns, rows, margins and gaps, shows the guides while typing and creates ordinary ones (0031).

**Decision.**

- **The dialog opens from the Guides menu beside Snap.** Opening it shows the rulers and guides if hidden, so the preview is always visible. It leaves the lock alone. Closing it returns focus to the Guides button.
- **It is modal, without a shade, and covers the right panel exactly,** with the panel's background and border, so that it reads as a thing of its own and hides nothing of the canvas. It takes the panel's place from the panel's element; with the panel collapsed, the place it has when expanded. The shortcuts and the canvas are off while it is open. It closes when the shown screen changes under it, as the live screen choice can do.
- **What is typed is only drawn.** Neither the dashboard, the guides, the history nor the saved record change before Create guides, and nothing snaps to it.
- **Values are whole numbers of pixels, 0 or more; an empty field is 0.** Each column and row needs at least 1 px between the margins and gaps. With 0 columns the column gap and the side margins count for nothing, and the same for rows.
- **At most 100 columns and 100 rows.** More than a dashboard has use for, and the 400 guides they give are still drawn without delay. With guides a few pixels apart, items under them are picked in the list or after zooming in.
- **Positions are each rounded from the first margin,** so that sizes differ by 1 px at most and the outer guides are on the margins.
- **Adding leaves out a guide where one is at the same place.** A use that changes no place is no undo step.

**Rejected.**

- A popover by the button: it is not modal, so item shortcuts would act behind it.
- A centred dialog: it would cover the guides it shows.
