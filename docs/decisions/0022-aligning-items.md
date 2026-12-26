# 0022 — Aligning and distributing items

**Context.** Several selected items are lined up or spaced out in one click (#168). Items may be turned, inside turned groups, layered, fractional, and have values that formulas, locks or group layouts set. Positions are written in whole pixels.

**Decision.**

- **In the container's axes, on what is drawn.** Each item counts by the upright box around its outline in the coordinates of the selection's container, so "left" in a turned group is the group's left. Live mode goes by the computed outline and static mode by the written one; the distance found is added to the written value.
- **A layer counts by the outline of its contents,** nested copies included. Its own extra copies do not: they follow the original, as when it is moved or snapped.
- **One item goes by its container:** the screen, or the inside of its group or button, clear of both the border and the padding on each side (the larger of the two: SimHub lays children out from the box's edge, not from inside the border). A layer has no size, so it is looked through.
- **Lines are whole pixels,** a half rounded down, and an item within half a pixel of its place stays. So aligning again changes nothing, and no item ends more than half a pixel from the line.
- **Distributing keeps the two items that make the common outline:** the one starting first and, of the others, the one ending last. The rest follow by the order of their centres, with equal gaps, negative when they overlap; the pixels left over widen the first gaps (from the left or top), one each. Among turned items, whose sizes are fractions, gaps may differ by up to a pixel.
- **Blocked is by the written key,** as for moving (0010), and only for an item that would have to move. The button then stays focusable, marked disabled, and says why.
- **The keys are Figma's:** Alt/Option + A, H, D, W, V, S. As for Option + G, the letter typed counts, and the physical key where another character is typed. So on a Mac, where Option types symbols, an AZERTY keyboard has them at the QWERTY places: align left on the key labelled Q, align top on Z. Elsewhere they follow the labels.

- **With several items selected** the buttons stand above the settings the items share (0035).
- **No key is known to be taken first.** The shortcuts are not handled in text fields, menus, dialogs, Preview or while the mouse button is down; otherwise the browser's default is prevented, as Chrome on Windows and Linux uses Alt + D for the address bar. macOS and Chrome on a Mac assign nothing to Option alone with these letters by default (their shortcuts add Command); this was not tried on a Mac, and a shortcut the owner or another app defines system-wide would win.

**Rejected.**

- Aligning in screen axes: in a turned group, no written value moves an item along them.
- Exact half-pixel lines: with whole positions, a second press could move items again.
- Distributing by centres or by the order of selection: the outline of the selection would change.

**Consequences.** Where items overlap a lot, distributing can change their order, and which one starts first or ends last. So items that already stand at equal gaps, in any order between the two ends, are left where they are.
