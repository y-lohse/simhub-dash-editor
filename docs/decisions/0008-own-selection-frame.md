# 0008 — Our own selection frame, handles and snapping

**Context.** Items are selected on the canvas (#160), and will be moved, resized, rotated and snapped there (#162 to #164). The conventions prefer an established library for a substantial problem. Four things decide whether one fits: rotated items inside rotated groups, the zoom of the canvas, several items at once, and blocking one direction because a formula or a group controls it. On top of that, positions and sizes are whole pixels, a layer has no box of its own, and items are drawn on a canvas, so there are no page elements to attach handles to (0001).

**Decision.** The outlines, the box selection and the coming handles are our own, drawn as SVG in the layer above the canvas (`src/app/SelectionLayer.tsx`).

- **The renderer says where items are.** `itemOutlines` in `src/renderer/item-outlines.ts` gives each item's box and the matrix that takes it to dashboard pixels, for the live screen and for the one the file writes. It uses the same functions as the drawing (`src/renderer/item-placement.ts`): there is no second copy of the layout, rotation or repetition formulas.
- **Clicks and box selection ignore opacity,** including that of a container. Turning off `Visible` or setting a layer’s repetitions below zero excludes the item and its contents. A transparent item still gets a dashed frame and is not a snap target.
- **Zoom is outside of it.** Outlines and hits are in dashboard pixels, and `src/app/dashboard-point.ts` converts to and from the screen.
- **Selected items share one container.** Their positions are then numbers in the same coordinates, and one inverse matrix converts a pointer movement for all of them.

**Rejected.** Compared in December 2026 by reading their code and documentation; `frameable-core` was also run on the cases above.

- **Moveable** (0.53.0): the best known, with handles, groups and snapping. It measures page elements through their computed styles, so every item would need an invisible element, nested and transformed as its groups are, which is the second copy of the layout we avoid. Its last release is from December 2023, a question whether it is still maintained has had no answer from its author since November 2024, and a wrong frame inside rotated parents is an open issue (#1111).
- **Konva's Transformer** (10.14.0): maintained, handles nested rotations, and its handles can be hidden one by one. It works on Konva's own scene, which would have to mirror every item, and it resizes by scaling and splits the result into scale, rotation and skew, where SimHub has a width and a height. It has no snapping to other items.
- **frameable** (0.3.0): the closest fit, as it computes on plain numbers and never reads the page. In our trial, a pointer movement in a rotated, zoomed group and a resize of a rotated item came out right. But:
  - stretching two items of which one is rotated changed that one's rotation from 20° to 10.3°; by default it refuses to stretch them freely;
  - it cannot block one direction of a move, except through a snapping function that puts the value back;
  - its first release is from September 2026, and its interface is not settled before 1.0.

**Consequences.** We write the resize and rotation maths ourselves, with unit tests on hand-computed cases. The matrix work it needs exists already, as the renderer draws with it. Snapping to other items is the part a library would save most on, so its issue may look at frameable again.
