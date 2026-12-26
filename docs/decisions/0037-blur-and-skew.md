# 0037 — Blur and skew

**Context.** SimHub blurs items (`BlurRadius`) and slants them (`SkewAngleX`, `SkewAngleY`); what that looks like is in `docs/format/simhub-item-model.md`, "Effects". A blur is drawn on every live frame, and a slanted item or group breaks what editing took for granted: that a container only moves and turns what is in it (#179).

**Decision.**

- **One place says how an item is turned.** `turnedAxes` in the model gives the directions of a skew and rotation, and drawing, outlines, clicking, resizing and snapping all use it.
- **A blur does not enlarge the outline,** as the item's box is what is edited. It does count for how large a new group or widget has to be, or its edge would be cut off.
- **The blur is the canvas's own `filter`, clipped to the item.** Without the clip Chrome filters the whole canvas for each item.
- **A blurred item that stays the same is kept as a picture.** It is made the second time an item is drawn unchanged, so that one that changes on every frame costs no picture, and dropped once a drawing goes without it. Buttons and widgets get none: what they hold changes without them.
- **Panel: a folded section Effects after Border.** Groups have no blur there and layers neither blur nor skew, as no public dashboard uses them so. One found in a file is kept and reported as not drawn. The skew fields go to 89°, as nothing is left of an item at 90°; values from a file or a formula are not limited.
- **Resizing goes along the item's own slanted directions,** and the opposite side stays. Several items scale as in 0011 and keep their angles. Only sides that are level or upright on screen snap.
- **Out of a slanted group an item gets the skew and rotation that keep its shape.** Not every shape can be written that way: a turned item in a slanted group can be longer than its width and height allow. It then keeps its centre and the directions of its sides, and a message names it.

**Rejected.**

- Changing the width and height of an item a slanted group stretched: text, borders and images would not stretch with it, and formulas may set them.
- Refusing to ungroup a slanted group: the few items that change are named, and it can be undone.
- Our own blur, pixel by pixel: more code that runs on every frame, for a blur that differs from SimHub's by at most 12 of 255 levels in the owner's screenshot.
- Keeping a picture of every blurred item from the first drawing: one more surface per item and frame when all of them change.
