# 0021 — Screen settings

**Context.** A screen has settings of its own (#197). The Properties tab already shows the selected items, the selected variable, or with nothing selected the dashboard. A screen is not selected the way they are: there is always one on the canvas, and with Auto on it changes by itself.

**Decision.**

- **Picking a screen in the list shows its settings**, and clears the item and variable selection. Selecting an item or a variable, pressing the canvas, Esc, or the "Dashboard settings" button leaves them. With nothing selected the dashboard's settings stand there, with a button for the shown screen's settings.
- **The settings stay with their screen**, not with the canvas. Turning Auto on to watch a formula or a role act keeps them; the panel says which screen the canvas shows.
- **Settings follow what the live computation does with them**: one that has no effect for the screen's kind, or in its widget file, is not shown, and its value is kept. The on/off formula and the update rate act on every kind, so every kind has them.
- **A background or foreground screen given another kind is detached** from the screens using it, in the same undo step, and a message names them. The same happens when it is deleted.

**Rejected.**

- Settings that follow the canvas: with Auto on, changing a role would move the panel to another screen while the user works on it.
- Keeping the references: the screen would still be drawn under others while Auto also picks it as a normal screen, and the choice could not name it.
- Asking before detaching: undo brings it back.
