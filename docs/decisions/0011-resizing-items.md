# 0011 — Resizing items

**Context.** Items are resized with eight handles and with Ctrl + Alt/Option + arrows (#163), also on a Mac: Chrome changes tabs with Cmd + Option + Left and Right and does not let a page have them. An item may be turned, inside a turned group, or one of several, and formulas, locks and group layouts set some of its values. SimHub has a width and a height, no scale and no skew.

**Decision.**

- **A handle needs exactly the values it changes.** It is shown when all of them are free, for every item it resizes. So a turned item needs its position for almost any handle, and an upright one only for the left and top ones.
- **A group that places a child by its size blocks that size.** Centred or against the far side, a wider or higher child moves on both sides, so no handle could keep the opposite one in place. The child has no handles in that direction, as when the group stretches it.
- **Shift and Alt/Option act only when what they change is free too.** Otherwise the drag goes on without them, and the status line says so.
- **A resize is computed from the values at its start,** in whole pixels, sizes first: the position is then rounded to keep the opposite side or corner in place, within one dashboard pixel.
- **One item is resized along its own axes.** Several items, and a layer's contents, scale within the upright box around them, in their container's coordinates.
- **A turned item among several is stretched along its own axes.** Its centre scales with the box, its angle stays, and its width and height are multiplied by how much the scaling lengthens those two directions. At 0° this is the plain scaling, at 90° width and height trade factors, and in between nothing skews. The items are then shifted together so that the side of the box opposite the handle stays where it was; the dragged side may end up short of the pointer.
- **An image with automatic size keeps its proportions.** Among several items it takes the smaller of its two factors, so it fits in the box it would have had.
- **An arrow key changes a size, keeping the item's own top-left side in place.** Right and Down grow, Left and Up shrink; on a turned item the arrow takes whichever of width and height runs closest to it.
- **A widget with automatic size has no handles,** and neither has a selection or a layer holding one.
- **An item of an unknown type is resized like any other,** as far as its JSON has the numbers (0005). A handle that would change a missing one is not shown.

**Rejected.**

- Scaling a turned item's width and height by the box's factors: a width of 100 at 90° would grow downwards when the box is made wider.
- Changing a turned item's angle to follow the scaled box: the exact result is a skew, and any angle chosen instead changes a value the user did not ask to change.
- Allowing only proportional scaling when a turned item is among several: a row of items could then not be made wider.
- Leaving a blocked value out and writing the rest: the opposite side would move.
