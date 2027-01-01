# 0031 — Guides placed by hand

**Context.** The user drags lines out of rulers to line items up with (#166). The owner decided that they belong to one screen and are undone like edits. A grid will create more of them (#167). They were first kept in the browser only; since #316 they are in a file of the dashboard (0045).

**Decision.**

- **Guides lie beside the package, not in it.** A step of the undo history (decision 0007) is a `Version`: the package and the guides of all screens (`src/app/guides.ts`). So one undo takes back whichever came last, and the package stays the same object when only a guide changes. A changed guide is something to save and export, but makes no new preview pictures (0045).
- **They are kept by the screen's identity,** `SCREEN_IDENTITY`, not by `ScreenId`, which may be missing or repeated and is the same in two widget files. They follow a screen that is renamed or moved, and a widget file that is renamed (decision 0026); undoing the deletion of a screen or of a widget finds them again. A widget has its guides on its own canvas, the same for every item that shows it.
- **A duplicated screen, or each screen of a duplicated widget, gets guides of its own at the same places,** in the same step: a copy is made to vary a layout. Pasted items bring none.
- **Saved, they name the file and the `ScreenId`,** as identities are new after a reload. Where the `ScreenId` is missing or repeated in the file, they name the screen's place instead. Where they are saved: 0045.
- **A drag changes nothing until it is let go.** Esc, a lost pointer and a release in another window leave the guide where it was. Let go on its ruler or outside the canvas, it is removed; a new one is then not added.
- **The pointer only drags a guide, it does not select one** (owner, December 2026). A click goes to what lies under it, as if the guide were not there, and dragging a guide leaves the selected items selected. A double-click types the position only where no item lies under it.
- **With the keyboard, the focus selects an unlocked guide.** It is a button on the page, so Delete, Enter and Tab need nothing more, and only the guide with the focus is deleted.
- **A guide is grabbed within 3 px of its line.** The zones at the corners and the handles of selected items lie over it.
- **A guide wins at the same distance,** also between the two axes when only one can snap (decision 0016). Otherwise it is one more line in the list of targets, so the Snap switch, Cmd/Ctrl, blocked values and turned groups work as for items. Hidden guides are not in the list. A guide itself does not snap.
- **The rulers lie over the canvas area,** 16 px wide: the room a fitted dashboard keeps to the edges anyway. Showing or hiding them moves nothing.
- **The Guides menu beside Snap** shows or hides rulers and guides together (Shift + R), locks guides, opens the grid dialog and deletes all guides of the shown screen in one undo step, even when hidden or locked.
- **A locked guide is only a line to look at and snap to.** The pointer passes through it and Tab skips it. Dragging from a ruler, typing on a ruler and making a grid still work; the new guides are locked too.
- **Visibility and locking are independent settings of the editor,** kept in `localStorage` like Snap, not in `dash-editor.json`.

**Rejected.**

- Guides on the `Screen` in the model, under a symbol key: they would follow every edit without any work, but the package would hold something that is no part of the dashboard, and moving a guide would make the preview pictures old.
- A history of their own: undo could not tell which of the two came last.
- Guides in the test state: it is not undone.
- Rulers that take room from the canvas: hiding them would move and scale the dashboard.
