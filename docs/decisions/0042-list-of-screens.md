# 0042 — The list of screens

**Context.** A widget's name stood small and grey over the generic name of its only screen, and the dashboard's settings were behind a button in the Properties tab. The owner found that "not intuitive at all" (#273). The owner then asked for the same tree as the item list (#287).

**Decision.**

- **The dashboard and each widget are rows,** named without the `.djson` ending, with their screens indented under them. No two files get the same name this way: import takes only files with that ending, from one folder.
- **Every screen has its own row,** even the only screen of a widget. Only screens carry marks. A widget with one screen still takes dropped items for it; holding items over a folded widget with several unfolds it.
- **The dashboard starts unfolded and widgets folded.** Folding changes neither the canvas nor the settings. Each file keeps its state while the dashboard is open, except that showing a screen unfolds its file.
- **A click shows just that row’s settings** (`src/app/settings-target.ts`). With nothing selected the shown screen’s settings appear. Opening is not a menu action; a screen is duplicated from its own row.
- **A click on a file's row leaves the canvas alone when it shows that file.** Else it opens the file: one above the canvas as it was left (0023), another widget on its first screen.
- **Dashboard and multi-screen widget rows bring Properties forward.** Single-screen widgets and screen rows leave the current tab in front (0021).
