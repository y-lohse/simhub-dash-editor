# 0010 — Moving items

**Context.** Items are moved by dragging and with the arrow keys (#162). Their `Left` and `Top` are in the coordinates of their container, which a rotated group turns, and formulas and group layouts set some of them.

**Decision.**

- **The written keys are what is blocked.** A formula or a group layout sets `Left` or `Top`, not a direction on the screen. In a rotated group, a blocked `Left` still leaves `Top` free, so the item slides along the group's vertical axis.
- **One function says why an item cannot move:** `whyNotMovable` in `src/model/move-items.ts`.
- **A locked item, its own lock or a container's, fixes both values,** also for what it is moved with. So does a locked item in a layer, which would come apart from the rest; a group takes its locked children along, as their values are relative to it.
- **A move is computed from the positions at its start,** and written in whole pixels. A direction that did not move keeps its value exactly.
- **A drag follows the pointer;** the movement is converted with the renderer's matrix of the group. A drag on a copy of a repeated layer moves the layer's contents by the same distance, so the dragged copy follows the pointer.
- **An arrow key changes one written value:** `Left` or `Top`, whichever axis of the container points closest to the arrow. A step in the screen's direction would have to be rounded to whole pixels in a turned group, where one press could then move nothing.
- **Arrow presses less than 1 s apart are one undo step.** The pause is longer than the delay before a held key repeats.
- **An item of an unknown type can be moved** when its JSON has `Left` and `Top` numbers. Only those two are written, and any binding on one counts as a formula (0005).
