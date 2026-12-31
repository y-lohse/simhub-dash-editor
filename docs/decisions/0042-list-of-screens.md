# 0042 — The list of screens

**Context.** A widget's name stood small and grey over the generic name of its only screen, and the dashboard's settings were behind a button in the Properties tab. The owner found that "not intuitive at all" (#273). The owner then asked for the same tree as the item list (#287).

**Decision.**

- **The dashboard and each widget are rows,** named without the `.djson` ending, with their screens indented under them. No two files get the same name this way: import takes only files with that ending, from one folder.
- **Every screen has its own row,** even the only screen of a widget. Only screens carry marks. A widget with one screen still takes dropped items for it; holding items over a folded widget with several unfolds it.
- **The dashboard starts unfolded and widgets folded.** Folding changes neither the canvas nor the settings. Each file keeps its state while the dashboard is open, except that showing a screen unfolds its file.
- **A click shows just that row’s settings** (`src/app/settings-target.ts`). With nothing selected the shown screen’s settings appear. Opening is not a menu action; a screen is duplicated from its own row.
- **A click on a file's row leaves the canvas alone when it shows that file.** Else it opens the file: one above the canvas as it was left (0023), another widget on its first screen.
- **Dashboard and multi-screen widget rows bring Properties forward,** as a click may change nothing else. Single-screen widgets and screen rows leave the current tab in front (0021).
- **Two marks:** the row of the screen on the canvas is filled, and the row whose settings Properties shows has a bar at its side. No row has the bar while an item or a variable is selected.
- **A screen just added or duplicated shows its own settings,** not those picked before it.
- **Delete does nothing in the list.** It would delete the items selected on the canvas, unseen from here. The other item shortcuts go on working, so that a copied item can be pasted on the screen just clicked.

**Rejected.**

- One mark for both: the settings may be the dashboard's, or stay with a screen the game has left.
- Leaving the dashboard for its first screen on a click on its row: the screen being worked on would be lost.
- One row for a widget with one screen, standing for both (#273): the owner asked for the same tree everywhere.
