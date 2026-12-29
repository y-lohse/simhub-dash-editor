# 0021 — Screen settings

**Context.** A screen has settings of its own (#197). The Properties tab already shows the selected items, the selected variable, or the settings of the dashboard or a widget (0042). A screen is not selected the way they are: there is always one on the canvas, and in live mode it follows the game (0041).

**Decision.**

- **Picking a screen in the list shows its settings**, in place of the item's and clearing the variable selection. The screen's item selection stays, as it comes back with its screen; the Properties tab is not switched to, so that Test values stay open while screens are picked. Selecting an item (also one already selected) or a variable, pressing the canvas or Esc leaves them. With nothing picked or selected the shown screen's settings stand there. The dashboard's and a widget's are picked in the same way, on their own rows (0042); no button switches between them.
- **One Esc, one level** (decision 0023): a selection that stays under the settings is cleared first, then the settings give way to the shown screen's, then an opened widget is left. When they are the shown screen's already, closing them would change nothing to see, so the same Esc goes on.
- **An opened widget** (0023) gets its screens' settings like any file; "On now" is what the opened copy computes, and the panel says when that copy's item ignores roles and the on/off formula.
- **The settings stay with their screen**, not with the canvas. Going back to the game to watch a formula or a role act keeps them; the panel says which screen the canvas shows. Editing the settings of a screen that was not picked counts as picking it.
- **Settings follow what the live computation does with them**: one that has no effect for the screen's kind, or in its widget file, is not shown, and its value is kept. The on/off formula and the update rate act on every kind, so every kind has them.
- **A background or foreground screen given another kind is detached** from the screens using it, in the same undo step, and a message names them. The same happens when it is deleted.

**Rejected.**

- Settings that follow the canvas: in live mode, a change of game state would move the panel to another screen while the user works on it.
- Keeping the references: the screen would still be drawn under others while the game also picks it as a normal screen, and the choice could not name it.
- Asking before detaching: undo brings it back.
