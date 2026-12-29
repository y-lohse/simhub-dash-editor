# 0042 — The list of screens

**Context.** A widget's name stood small and grey over the generic name of its only screen, and the dashboard's settings were behind a button in the Properties tab. The owner found that "not intuitive at all" (#273).

**Decision.**

- **The dashboard and each widget are rows,** named without the `.djson` ending, with their screens indented under them. No two files get the same name this way: import takes only files with that ending, from one folder.
- **A widget with one screen is one row,** which stands for both: it takes dropped items and shows the screen's marks. Renaming, duplicating and deleting there act on the widget. The screen's own name is in its settings. The dashboard and its screens are always rows of their own.
- **A click shows the settings of what the row stands for** (`src/app/settings-target.ts`): a file's, a screen's, or both for a widget with one screen, the widget's first. With nothing selected the shown screen's stand there, by the same rule.
- **A click on a file's row leaves the canvas alone when it shows that file.** Else it opens the file: one above the canvas as it was left (0023), another widget on its first screen.
- **A file's row that stands for no screen also brings the Properties tab forward,** as a click may change nothing else. Rows that show a screen do not, so that Test values stay open while screens are picked (0021).
- **Two marks:** the row of the screen on the canvas is filled, and the row whose settings Properties shows has a bar at its side. No row has the bar while an item or a variable is shown there.
- **A screen just added or duplicated shows its own settings,** not those picked before it.

**Rejected.**

- Dropping the screens of widgets from the list: a widget can have several, chosen by a formula.
- One mark for both: the settings may be the dashboard's, or stay with a screen the game has left.
- Leaving the dashboard for its first screen on a click on its row: the screen being worked on would be lost.
