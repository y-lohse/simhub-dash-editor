# 0044 — Saving to the user's own files

**Context.** Replaces 0009, by which one dashboard was kept in the browser and exporting was the real backup. The owner wants his own files to be where a dashboard is stored (#293): what is opened from the computer is saved back to the same place, without exporting. Closing or reloading the page must still lose nothing, and browsers that cannot write files must go on working as before.

**Decision: the user's files.**

- **The File System Access API,** recognised by `showDirectoryPicker`, not by the browser's name. A dashboard opened in Chrome or Edge has a **place** (`src/app/place.ts`): the folder, or the `.simhubdash` as a place with one file. The place is all that knows which of the two it is. Dashboards opened without it have none, and are kept in the browser only.
- **Autosave overwrites the file and keeps no earlier version.** Decided by the owner. The undo history is still lost on reload.
- **When.** One second after the last change, half a second after the browser's copy; when the page is left or comes back; and ten seconds after a save that failed. One save at a time: a change made meanwhile is saved after it.
- **Only what changed is written.** Each file on disk is known by its time, its size, a digest of its bytes and a digest of what the editor writes for the part of the dashboard it holds. A file is written when the last of these differs. So a file SimHub laid out differently is not rewritten, and neither is anything after an update of the editor that lays files out differently. The bytes that were opened are kept while the page is open, and written back when a change is undone.
- **Only what was read is changed.** `_Backups/`, hidden files and folders, the system's own files and Chrome's `.crswap` files are never read, and so never written, deleted or taken for a change. A name starting with a dot is refused for a dashboard or widget, as its file would be hidden.
- **Only the dashboard's own files are watched:** the `.djson` files, those named after them, the fonts and their named licence files (0032), and the editor's own `dash-editor.json` (0045). Notes, an unrelated licence or a README beside them are kept in the package for export, but a change, addition or deletion of one counts for nothing and is never written over.
- **`_Backups/` inside a `.simhubdash`** is copied from the file on disk into each new one, as replacing the file would delete it.
- **The order** is images and widgets, then the dashboard's own `.djson`, then deletions. A file whose new name differs only in case is deleted first: on Windows and macOS both names are the same file.
- **Changes made outside** are looked for before each save, again right before writing, and when the page gets the focus. Time and size are compared first, and the bytes only when those differ. With nothing unsaved the new version is loaded, with the test values kept. Loading from disk is one undo step, also when the user chooses it over unsaved changes. Each step uses the original bytes of its own load, while comparisons are always against the latest known files. Otherwise the user chooses, and nothing is written until then. A version that cannot be read never replaces the open dashboard. Files that another program added stay when the user keeps his version.
- **A save cut off** is finished the next time. Before the first file is written, the browser's copy notes what is about to be. So the editor tells its own half-finished save from a change made outside.
- **Permission** is looked up before each save. Without it nothing is read or written, the top bar has the button that asks for it, and the changes wait in the browser's copy.
- **Preview pictures** are redrawn after ten seconds without a change, or before another dashboard replaces the open one. They are kept beside the undo history, so that undo does not bring old ones back, except to the opened version with its own. Pictures that cannot be made leave the old ones.
- **Export is not saving.** The top bar has the export button only for a dashboard without a place; the File menu exports any dashboard, as a `.simhubdash` is the one file SimHub imports. An export of a dashboard with a place does not make its changes count as saved.
- **Replacing the open dashboard** first saves what waits, and asks only about changes that no file holds: for a dashboard with a place its own files, otherwise an export.
- **A `.simhubdash` is zipped in a worker,** as that takes 50 to 75 ms and would hold up the canvas. The worker is part of the page's own script: a page left open while a new version is published could not load it later. The images' own zip has a fixed time inside, so that the same images give the same bytes.

**Decision: the browser's copy.** It is written as before, also for a dashboard with a place: it is what survives a lost permission or a crash.

- **IndexedDB, through `idb-keyval`.** Database `simhub-dash-editor`, store `dashboard`, one record under the key `open`. The page asks the browser to keep its storage (`navigator.storage.persist()`).
- **The record** (`src/app/stored-dashboard.ts`):
  - `version`: 1.
  - `folderName` and `files`: the dashboard folder as export writes it, without the zip around it. It is read back through import, so what export keeps is kept.
  - `unexported`: whether there are changes that are not saved, in that sense.
  - `testState`: inputs, cars and hardware values, as the app holds them. IndexedDB copies maps and bigints as they are.
  - `guides`: the guides that are not in `files`, which has the editor's own file (0045): those of records made before there was that file, and of a dashboard whose file cannot be read.
  - `place`, when it has one: the handle, what is known of the files, and what a save is about to write.
- **A dashboard made without a folder counts as not exported** from the start: no file of the user holds it.
- **One record, written whole,** so that everything in it always belongs together. With two tabs, the last write wins; in the user's files, each tab sees the other's save as a change made outside.
- **When.** At once after opening, exporting or saving to the file, after a pause of half a second for other changes, and when the page is hidden or left. A reload hides the page only as it goes, so the write starts at `beforeunload` and is committed by hand.
- **The version** goes up with every change of the record that the previous code would misread, the shape of the test state included. A record of another version is not read: the start page says so, and the record stays until another dashboard replaces it.

**Accepted limits.**

- Chrome lets a page open nothing in `Program Files` or `AppData`, so not SimHub's own `DashTemplates`, and not Home, Desktop, Documents or Downloads themselves, only folders in them. It reports a refused folder like a cancel.
- Refusing Chrome's question about a picked folder opens nothing, for the same reason. Opening it for reading first and asking to write afterwards would ask twice each time. A picked `.simhubdash`, and anything dropped, opens all the same.
- With a single `.simhubdash` nothing can be put beside it.
- The files of a folder are saved one after another, each in one go. Closing the browser in the middle can leave files of two versions until the dashboard is opened again.
- Between the last comparison and the write there is a moment in which another program's change would be lost.
- The permission is for the whole origin, not for the editor's path.

**Rejected.**

- `FileSystemObserver`: Chrome only, since version 133, and comparing before each save is needed anyway.
- Comparing times alone: git and synchronised folders touch files without changing them.
- Keeping what the files held in the browser instead of digests: it would double what is stored.
- Making the browser's copy a place like the folder and the file: it holds more than a dashboard's files, and nobody else changes it.
- Storing the model object: the structured clone of IndexedDB drops the symbol-keyed records of decision 0005.
- `localStorage`: text only, a few megabytes, and it blocks the page while writing.
- Dexie or `idb`: queries, indexes and schema upgrades that one record does not need.
- Saving the undo history: not wanted by the owner, and it would grow without limit.
