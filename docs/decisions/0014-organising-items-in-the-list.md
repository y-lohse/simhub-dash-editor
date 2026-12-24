# 0014 — Organising items in the list

**Context.** Items are reordered and moved between containers and screens by dragging in the item list, by shortcuts and by the right-click menu (#193).

**Decision.**

- **The browser's own drag and drop.** It starts after a few pixels, leaves clicks alone, is cancelled by Esc and reaches the screen list. Mantine's `Tree` can drag one item at a time and cannot choose a level where several containers end on one line.
- **Where containers end on one line, the pointer chooses the level** by how far to the right it is.
- **A lock holds what a move would write, not the order.** A locked item can be reordered in its container. It is not taken into another container or onto another screen, by the rule that stops moving it on the canvas (0010); other items moved with it go.
- **The shown screen does not follow** items dropped on another one. The user goes on organising the screen they are on; the items stay selected where they went (0007).
- **A button takes items like a group,** as it holds them like one.
- **A screen takes items at its front.** Dropping on their own screen brings items out of their containers, and does nothing for those directly on it.
- **Brackets are read as the character typed,** with whatever Alt or Shift the keyboard needs for it. Ctrl + Alt counts as AltGr outside a Mac, so a Windows keyboard that needs AltGr for brackets has no key for one step: the menu has it.

**Rejected.**

- A drag and drop library: the target place is our own logic in any of them, and the native events cover the rest.
- Reading brackets by physical key: French keyboards have them elsewhere.
