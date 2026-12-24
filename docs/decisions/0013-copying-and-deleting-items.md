# 0013 — Copying and deleting items

**Context.** Items are copied, cut, pasted, duplicated and deleted (#192). More actions on the selected items will follow in the same menu (#193, #194, #201).

**Decision.**

- **The clipboard is the open dashboard's own,** not the system's: copying to another dashboard is not wanted yet, and the browser asks for permission to read its clipboard. It holds the screen's items and outlines as they were, which later edits do not change, as they make new objects. It is state of `DashboardView`, so it ends with the dashboard.
- **The keys are read from `keydown`,** like the other shortcuts. With no item selected, or with page text selected, copying is the browser's.
- **Paste keeps the place on screen** with `keptPlaces`, as a move to another container does (0007). Back in the container it came from, an item is written as it was.
- **A container holding a locked item is not deleted or cut,** like a locked item: the lock would be lost with it. This matches moving a layer (0010).
- **Only the pasted items themselves get a free name.** What they hold keeps its names, which SimHub lets repeat.
- **Undo brings back the selection** an action changed. The app remembers it by the version of the dashboard before the action.
- **The right-click menu is a list of entries** (`ItemMenuEntry`), shared by the canvas and the list.

**Rejected.**

- The browser's `copy`, `cut` and `paste` events: they would fill the system clipboard with nothing another dashboard can use.
- Keeping the selection in the undo history: only these actions remove the selected items.
