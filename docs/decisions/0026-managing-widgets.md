# 0026 — Managing widgets and the values they receive

**Context.** Widget files are created, renamed, duplicated and deleted in the editor, and each item sets the values its copy receives (#200). A widget is known by its file name everywhere: items name it, its other files are named after it, and the live state, the open canvas and the loaded images were kept under that name.

**Decision.**

- **A file has an identity,** as items, screens and variables have: a symbol key given by import, never exported (`src/model/file-identity.ts`). What the editor remembers about a file goes by it, so a rename restarts nothing, closes nothing and keeps its images drawn, and undo finds the same file. A duplicate is another file, and so is everything in it.
- **Everything named after the file is its own.** Files that start with its name and a dot follow a rename, are copied by a duplicate and go with a delete, whether or not the editor knows what they are.
- **A rename reaches every item,** in all files, containers and spellings, in the raw JSON of unsupported items too, for the reason decision 0017 gives. A formula that gives the file is not rewritten; one message lists the items that have one.
- **Names** follow the rules of a new dashboard's, and are refused when the dashboard, its folder, a widget or a left-over file has them, whatever the case. The folder's name is refused because import would take that file for the dashboard. A rename to a name that items already ask for is refused when the widget would then contain itself.
- **A dashboard that was alone may get a metadata file** with its first widget. Beside other files, import and the editor tell the dashboard by its folder's name or its metadata; one with neither could not be opened again.
- **Deleting asks only when an item may show the widget:** it names it, or a formula gives its file. Items stay as they are and show the placeholder.
- **Undo of a delete opens the widget again** if it was open, unlike the undo of a deleted item (decision 0023): the delete is what closed it.
- **Values received are the item's formulas.** The list has the variables the widget takes from its dashboard, then those it reads without declaring. A value is unused when the live computation gives it no effect: a repeated name, a variable the widget does not take, one it never reads. Unused values are kept until the user removes them.
- **A formula opened for a value not set writes nothing** until something is typed, so looking changes nothing.
- **Copied items follow a rename:** what is pasted names the widget as it is called then, so the check against a widget inside itself sees it.

**Consequences.** The live state of a passed value goes by its identity, not its place, so removing one leaves the others going. A variable whose passed value is taken away starts on its own formula.

**Rejected.**

- Keeping the file name as the key and moving what is stored under it on rename: undo, redo and the canvases above would each need the same move.
- Rewriting items to another widget, or removing them, when theirs is deleted: the user may bring the file back.
- Showing passed values the widget ignores as if they worked: Revision Endurance has one, and it looks like a setting that does nothing.
