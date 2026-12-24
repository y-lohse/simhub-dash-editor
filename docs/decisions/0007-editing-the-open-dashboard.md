# 0007 — How the app holds and edits the open dashboard

**Context.** The app shows a running dashboard: timers count, variables add up, fonts and images are loaded, test values are set. An edit must show at once and leave all of that alone, while opening another dashboard starts it over. Decision 0005 already says an edit is a copy (`{ ...props, Left: 3 }`), so the package object changes with every edit and can no longer say which dashboard is open.

**Decision.**

- **One document.** `App` holds one `OpenDocument`: the current `DashboardPackage`, what import warned about, and an `id`. An edit replaces the package. Opening a dashboard makes a new document with a new `id`, also when it is the very same file.
- **The `id` is the identity, never the package object.** `DashboardView` is keyed by it. What belongs to the open dashboard (live state, shown screen, selection, loaded fonts and images) is state of that component, so it lives through every edit and starts over with the next dashboard, with nothing to reset by hand. Test values, cars, hardware values and game state are part of the document, which starts them over too (decision 0009).
- **An edit is a function from package to package** (`Edit`). It is applied to the latest package, so two edits in a row both count, and dropped when another dashboard was opened meanwhile. The functions in `src/model/edit-dashboard.ts` are pure and make new objects of the target and of what contains it only; siblings, other screens and other files are the same objects. An edit that changes nothing returns the same package. An edit naming a place that does not exist throws: that is a programmer error.
- **An item of an unknown type can be renamed.** This adds one write to the reads decision 0005 allows on opaque items: the user's own `Name`. The rest of its JSON stays untouched. Locking is the same: `IsFreezed` is read, written and removed.
- **Undo is the list of earlier packages** (`src/app/history.ts`), part of the document, so it starts empty with each one. Undo and redo put one of those packages back, the same object; the live state takes that like any other edit. There is no limit on the number of steps: a step holds only what its edit copied.
- **One gesture is one step.** `onEdit(edit)` is a step of its own. For a gesture of several changes, such as a drag, the caller makes a `Symbol()` when it starts and passes it with each change: `onEdit(edit, gesture)`. Changes with the gesture of the latest step join it; an undo or redo ends that. A gesture that ends with the content it began with leaves no step, and what could be redone stays.
- **The live loop is not restarted.** It reads the latest package on every frame. A frame names the version it was computed from, and the canvas draws dashboard, screen and widgets of that one version.
- **What the live state remembers is checked against what it came from.** Its keys are places (file, screen, item path), which an edit does not move. So whatever would hide a written change also remembers its source:
  - Computed items and screens are reused only for the same source object.
  - A refresh limit holds only while its item or screen is the same object. For a screen or an item that can contain a widget, the widget files must be the same too.
  - The value a binding keeps when its formula fails is dropped when the written value of that property changes.
  - An `EvaluateOnlyOnce` variable is computed again when its formula object changes.
  - The page a `FreezePageChanges` widget stays on is chosen again when its written index or flag changes.
- **Fonts and images are cached by their source.** An image is decoded once per bytes object, and the font list is loaded once per list object; edits share both. After a change of either, the previous ones stay in use until the new ones are ready. Only then, once the canvas has drawn with the new ones, is what is no longer used released.
- **Values the user set are kept by input name** and are not cleaned up when the dashboard stops reading an input, so they are there when it comes back.

**Rejected.**

- A "continues the last step" flag on a change: when a gesture's first change alters nothing, the next one would join the step before the gesture.
- Inverse edits: each edit would need a second function, and keeping the packages costs little.
- Telling "edited" from "opened" by comparing packages (same folder name, same `Id`, shared objects): the same file opened twice must start over, and copies of a dashboard share their `Id`.
- Changing the model in place and signalling the change: every cache that compares objects would show stale content, and the earlier versions would be lost.
- Immer or a state library: the edits are a path walk and a spread. Whether Immer's drafts keep the symbol-keyed records of decision 0005 would be one more thing to rely on.
- Clearing the computed items, refresh limits or kept values on every edit: simple, but a drag would then switch off every refresh limit on the screen and compute every item again.
- Identifying items by a generated id instead of their path: nothing needs it while edits keep items where they are.

**Consequences.** Earlier packages stay valid and cheap to keep. Adding, removing or moving items shifts the paths the live state is keyed by, so such an edit needs more than this record gives. Changing the font list loads the whole list again, because the family names and line metrics are chosen across all its files.
