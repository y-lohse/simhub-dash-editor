# 0018 — Grouping items

**Context.** Items are wrapped in a group or a layer, and containers dissolved (#194). Nothing is to move on screen.

**Decision.**

- **Places come from what the canvas shows** in the current mode, through `keptPlaces`, as for a move to another container (0007). A formula stays as it is and is named in the notice when it will not keep the item in place.
- **A new group's box is in whole pixels** and holds its items as far as they are drawn, rotated ones and every copy of a repeated layer included. It is not resized afterwards: a formula that later moves or grows an item past it is cut off.
- **An empty container goes on the screen,** in front; an empty group is 200 × 100 in the middle.
- **A lock follows the list's rule** (0014): a locked item is not taken into a new container, the others are. A locked group or layer, or one holding a locked item, is not ungrouped, as it is not deleted.
- **Ungroup acts on every selected group and layer.** Other selected items stay; the menu says why a button, an unsupported or a locked one cannot be ungrouped.
- **A container that lines up its items** places a new group as one item, and freed items one by one. The notice says so.
- **The new container needs no id:** SimHub writes none on groups and layers. It gets a free name.
