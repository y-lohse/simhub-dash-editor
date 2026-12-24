# 0007 — How the app holds and edits the open dashboard

**Context.** The app shows a running dashboard: timers count, variables add up, fonts and images are loaded, test values are set. An edit must show at once and leave all of that alone, while opening another dashboard starts it over. Decision 0005 already says an edit is a copy (`{ ...props, Left: 3 }`), so the package object changes with every edit and can no longer say which dashboard is open.

**Decision.**

- **One document.** `App` holds one `OpenDocument`: the current `DashboardPackage`, what import warned about, and an `id`. An edit replaces the package. Opening a dashboard makes a new document with a new `id`, also when it is the very same file.
- **The `id` is the identity, never the package object.** `DashboardView` is keyed by it. What belongs to the open dashboard (live state, shown screen, selection, loaded fonts and images) is state of that component, so it lives through every edit and starts over with the next dashboard, with nothing to reset by hand. Test values, cars, hardware values and game state are part of the document, which starts them over too (decision 0009).
- **An edit is a function from package to package** (`Edit`). It is applied to the latest package, so two edits in a row both count, and dropped when another dashboard was opened meanwhile. The functions in `src/model/edit-dashboard.ts` are pure and make new objects of the target and of what contains it only; siblings, other screens and other files are the same objects. An edit that changes nothing returns the same package. An edit naming a place that does not exist throws: that is a programmer error.
- **An item of an unknown type can be renamed.** This adds one write to the reads decision 0005 allows on opaque items: the user's own `Name`. The rest of its JSON stays untouched. Locking is the same: `IsFreezed` is read, written and removed. Moving one writes its `Left` and `Top` (0010).
- **Undo is the list of earlier packages** (`src/app/history.ts`), part of the document, so it starts empty with each one. Undo and redo put one of those packages back, the same object; the live state takes that like any other edit. There is no limit on the number of steps: a step holds only what its edit copied.
- **One gesture is one step.** `onEdit(edit)` is a step of its own. For a gesture of several changes, such as a drag, the caller makes a `Symbol()` when it starts and passes it with each change: `onEdit(edit, gesture)`. Changes with the gesture of the latest step join it; an undo or redo ends that. A gesture that ends with the content it began with leaves no step, and what could be redone stays.
- **The live loop is not restarted.** It reads the latest package on every frame. A frame names the version it was computed from, and the canvas draws dashboard, screen and widgets of that one version.
- **Items have an identity, and the live state is keyed by it.** Adding, removing or moving an item shifts the paths of others, so an item carries an id: a number under a symbol key (`ITEM_ID`) next to its `kind` and `props` (`src/model/item-identity.ts`).
  - Import gives every item an id, and `insertItems` gives new ones to all it inserts, with what they hold. So a copy, or an item put where another was, starts afresh.
  - Edits copy the item object with spread, which copies the symbol key; `moveItems` moves the object itself. Undo and redo put back packages whose items have the ids they had. None of them has to tell the live state anything.
  - It is never exported: export writes `props` only. The browser's record is made of exported files (decision 0009), so a restored dashboard gets new ids. Unlike the `Id` or `Sid` that SimHub writes on some items, no copy made in SimHub can repeat it.
  - Memories, last values, refresh limits, widget states and passed variables are keyed by the item's id. An extra copy of a repeated layer adds the copy number and the layer's id, so the copies keep theirs too. An item without an id, which only a package not made by import has, is keyed by its place.
  - Results stay named by path (`LiveScreen.widgets`, `layerCopies`), as the renderer looks them up in the same version of the package.
  - The state of a removed item stays. When undo brings the item back it goes on where it stopped, as an item does that was hidden by `Visible`: a timer has run on, and `changed()` sees what changed meanwhile.
  - **Variables have an identity too** (`src/model/variable-identity.ts`), given by import and by adding one, and their live values and memories are keyed by file and identity.
  - Screens and the formulas of screens have no id: they are still keyed by file and index.
- **The selection, the inspected item and the problem links go by the id too.** The selection keeps the ids next to the paths, and looks for them when an item is no longer at its path, also on other screens. Items that end up in different containers cannot be selected together (decision 0008), so those with the item chosen last stay. A formula problem carries the id of its item.
- **Adding, removing and moving** (`src/model/edit-structure.ts`) name places by the paths and indices from before the edit, and work them out in one pass, so that no index shifts on the way. Several items keep their file order. Moving a container into itself throws, like any place that does not exist.
- **Staying in place on screen is the renderer's part** (`src/renderer/kept-places.ts`), as it knows where items are drawn (decision 0008). `keptPlaces` gives the items as they must be written for another container; the caller writes them and moves them in one edit. It never touches a formula: it lists the ones that go on giving a value meant for the old container. An item of an unknown type gets its `Left`, `Top` and `Rotation` too, and `Width` and `Height` when it leaves a group that stretched it. These are further writes that decision 0005 does not name; the rest of its JSON stays untouched.
- **What the live state remembers is checked against what it came from.** Its keys stay the same through an edit. So whatever would hide a written change also remembers its source:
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
- Moving the keys of the live state along with each edit: every edit, undo and redo would need a table from old to new places, applied to each map and to the nested state of every widget that shows the file, in step with the frame that first uses the new package. A forgotten one would silently give an item the timers of its neighbour.
- Matching the items of two versions by object: an edit that moves an item and writes its new position makes a new object.
- An id on `props`: it would be exported, and an item of an unknown type would gain a key.

**Consequences.** Earlier packages stay valid and cheap to keep. Whatever makes items without `insertItems`, such as duplicating a screen or a file, must pass them through `asNewItem`, or the copies share the originals' state. The containers are listed in one place, `src/model/containers.ts`: with a new kind added there, edits, ids, selection and problem links go into it. The state of removed items is kept until another dashboard is opened. Changing the font list loads the whole list again, because the family names and line metrics are chosen across all its files.
