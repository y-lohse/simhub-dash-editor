# 0045 — The editor's own file in the dashboard

**Context.** Guides (0031) were kept in the browser's one record, so opening another dashboard lost them for good (#316). The owner decided that guides, and any other data the editor needs and SimHub has no place for, are stored with the dashboard. This replaces the part of 0031 that keeps guides out of the files.

**Decision: the file.** Its layout is in `docs/format/package.md`, "The editor's own file".

- **One file, `dash-editor.json`,** in the dashboard's folder. The name does not start with a dot, as the editor and some tools leave hidden files alone. Nor does it start like a `.djson`, as SimHub clears away some files that do.
- **Each kind of data has a key of its own.** Keys the editor does not know are written back, so that a later version can add one without this one losing it. What is inside `guides` may change only with a new `version`.
- **It exists only when there is something in it.** So a dashboard without guides is written as before.
- **A file that cannot be read is never written.** That is one that is damaged, of a later version, or with anything in `guides` that the editor would not write back. It stays a file like any other that the editor does not understand, a warning says so, and guides placed meanwhile are kept in the browser's record only.
- **Guides of a screen that is gone are dropped** with the next change of the file. Those of a widget file that is there but cannot be read, such as one with a merge conflict, are written back.

**Decision: how it is saved.**

- **Guides stay beside the package in a `Version`, and the file is added only to the package that is written.** `savedPackage` (`src/app/open-document.ts`) gives the present version's package with the file in it. It is the same object for the same version, and the package itself when there is no file. Saving, exporting, the browser's record and "unsaved" all take that one; the canvas, the edits and the preview pictures go on taking the package alone. So everything that tells versions apart by comparing objects works as before. A moved guide is a change to save, and the pictures stay.
- **From there it is a file like the others** (0044): written only when its content differs, its opened bytes written back after an undo, watched, and part of the question when both sides changed. Reading takes it out of `otherFiles`, so it is never written twice.
- **The browser's record stays at version 1.** It holds the file among the dashboard's files. Its `guides` are read from records made before this, and then count as a change to save. They are written only for a dashboard whose file cannot be read.
- **After a change made outside, the guides are those of the files,** as the rest of the dashboard is. Only when the file cannot be read do the open dashboard's guides stay.

**Accepted limits.**

- A screen without a `ScreenId` of its own is named by its place. If another program moves it, its guides go to the screen now at that place.
- If the files also changed outside since an old record was made, its guides are part of the unsaved changes that the question is about. Loading the version on disk drops them.
- When another program damages the file while changes here are unsaved, the user is asked as for any file. Keeping his version writes over the damaged one.
- In a `.simhubdash`, a moved guide writes the whole file again, as any change does.

**Rejected.**

- Guides in the package while it is edited, on the `Screen` or as one of `otherFiles`: every guide would make a new package, and the pictures, the live state and the canvas would take it for a changed dashboard.
- Comparing versions instead of packages: a guide placed and removed again would count as a change, and so would one that the damaged file cannot take.
- Keys in the `.djson`: SimHub would probably drop them when it saves.
- One file for each `.djson`: a screen's guides are a line or two, and a widget that is renamed or deleted would need one more file to follow it.
