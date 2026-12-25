# 0023 — Widgets on their own canvas

**Context.** A widget is edited with the values that the copy clicked on gets (#199). A widget file is shown by many items, each with its own passed values, variables, timers and screen (decision 0007), and one widget can hold another. Opening, editing and leaving must restart none of it.

**Decision.**

- **The dashboard goes on as a whole; the canvas shows a part of it.** A frame is computed as without an opened widget. When the computation reaches the opened item, what it gives of the widget is collected apart, as if the widget's screen were the one shown: paths, problems and variables start in it (`src/live/opened-widget.ts`). The live state's keys are the same, and nothing is computed twice. The property panel, the formula editor and the variables read the item's own live state.
- **What is opened is a way of items,** from a screen of the dashboard through widget items to the last one, each by its id. The canvases on the way are held as they were left (`src/app/opened-widgets.ts`).
- **Everything on the way is held:** the screen each item is on, and the widget file each one shows. The dashboard goes on with the screen the widget is on, as with one picked by hand, whatever the automatic choice says meanwhile. So a formula cannot take away the canvas being edited.
- **The opened widget follows the screen its item shows.** This is what "Auto screen choice" means there. A screen of the file picked in the list is shown instead, for the same copy, and is held until Auto is switched on again; the item's own choice goes on being made, and the list marks it.
- **A hidden widget is computed while it is open,** as are the hidden items and layers it is in, but nothing beside it in them. The path says that the dashboard hides it. Its timers run meanwhile.
- **From the list, the first item naming the file is opened:** in the main file, in the order of the file, or else in a widget the main file shows. When only a widget that the dashboard does not show has such an item, that widget runs on its own variables. Without any item, so does the file itself. A screen of a file already on the way is shown there, for the same copy.
- **Going back** selects the widget item and brings back the zoom and position the canvas was left with. Auto comes back if it was on and still shows the screen with the item; otherwise the screen stays and Auto is off.
- **The way closes by itself** down to the canvas whose item is deleted or no longer names the file, by an edit or an undo. A deleted screen of the opened file gives its place to the nearest one. An undo does not open anything again.
- **Esc goes back one level only when it has nothing else to do.** Each use of Esc calls `preventDefault`, as the next listener may already see the state the first one left.
- **The note counts items, by the name they write:** in every file and container, in any spelling, also inside items of an unknown type. An item in a widget shown twice is one item. One that gets the file only from a formula is not counted.

**Rejected.**

- Computing the widget by itself with a copy of its live state: counters would go apart from the dashboard's, or be put back when leaving.
- Computing it a second time after the dashboard with the same state: variables that count would count double.
- Filtering the results of the whole dashboard by the item's path: the problems of two items of the same name are listed once, so the copies could not be told apart.
- Showing a hidden widget as its file writes it: it is often hidden just because the test values do not show it, and it could not be edited with its values.
- Editing in place, over the dashboard: agreed otherwise with the owner.
