# 0035 — Editing several items at once

**Context.** With several items selected, the property panel shows the settings they share and a change applies to all of them (#173). The items may be of different types, some of their values are set by formulas or missing from the file, and each has its own limits and defaults.

**Decision.**

- **Two types share a setting when their rows in the settings table say the same:** key, name, section, limits, unit and choices (`src/app/shared-settings.ts`). So a new row needs no list of what it is shared with. An image's and a button's automatic size are one setting; a widget's is another, as it does not follow an image. The arc's and the linear gauge's "Value" are one, their minimums have different keys.
  - A setting shown only with another one (the scale of an automatic size, the item align of a column) is shared when it would show for every item, by the written value.
  - The first screen is shared only by widgets that show the same file: its number means a screen of that file.
  - Unsupported items share the box and visibility that decision 0005 lets the editor write. A number that one of them lacks is not offered.
- **"Mixed" compares what the fields would show,** defaults included, not what the file has: an unset colour and the same colour written out are equal, and so are `#ffffffff` and `#FFFFFFFF`, or two texts that differ in their kind of line breaks. A colour picker opened on mixed colours starts from the first item's.
- **A sum that starts with `+` adds to each item's own value.** `+10` adds 10 and `+-10` takes 10 away. `-10` is a negative number and `*2` is refused, as for one item, where `+10` is still just 10. Dragging the label adds as well. Each item stops at the limit by itself; a drag counts from the values at its start, so one that stopped keeps its distance when the pointer comes back.
- **Only what has to change is written.** An item that shows the new value already stays the same object, and a default it omits is not written out. A value taken back within a step gives each item back as it was.
- **Formulas:** in live mode a setting with a formula on any of the items is not edited, and says on how many. In static mode the written value of all items changes and the formulas stay. Formulas are added and edited for a single item only; the panel says so once.
- **Position is each item's own `Left` and `Top`,** in its container's coordinates. Selected items are always in one container (0008), so an item and its content are never written together.
- **Locks and group layouts do not block the panel,** as for one item: a lock is against accidents on the canvas.
- **Reset** takes the key out of every item whose default is known; one without a known default keeps its value.
- **Fields write to the items they were drawn for,** by id. Another selection makes new fields, so nothing typed for one selection reaches another.
- **Gradients** share their direction, and their stops when all have the same number of them.

**Rejected.**

- A list of shared settings per pair of types: it would have to follow every new row.
- `-10` as "take 10 away": a negative position could then not be typed for several items.
- Leaving out the items with a formula in live mode and writing the others: the change would silently reach only some of what is selected.

**Consequences.** Several texts with different contents cannot be emptied in one go, as an empty field that says "Mixed" means no change: type something first, then empty it.
