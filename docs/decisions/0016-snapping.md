# 0016 — Snapping to items and to the screen

**Context.** A drag that moves or resizes snaps to the edges and centres of other items and of the screen (#165). 0008 left open whether a library would serve. Items may be turned, inside turned groups, and have values that formulas, locks or group layouts set, and positions and sizes are whole pixels. Guides (#166) will add targets.

**Decision.**

- **Our own, on lines in dashboard pixels** (`src/app/snap.ts`): a target is a vertical or horizontal line with the length it covers. More kinds of targets add lines to that list.
- **The distance is 6 screen pixels** at every zoom. Each axis of the screen snaps on its own: the nearest pair of a moving and a target line wins; at the same distance the target further left or up, then the movement left or up. The order of the items plays no part.
- **Targets are what is drawn when the drag starts,** and stay there: the screen, and the surrounding box of every visible item, those in extra copies of repeated layers included. Not: what is moved or resized, what it holds and its copies, hidden items and ones cut off altogether, layers (nothing of their own is drawn), and, for a resize, the items a stack places after a resized one, as they move along. A live item that moves during the drag leaves its line behind; following it would make the dragged item tremble.
- **A copy dragged with Alt/Option has the originals as targets** too.
- **A move snaps the common outline of the selected items** (the originals', also when a repeated copy was grabbed). The position is rounded to whole pixels afterwards, so a half-pixel match is rounded, and in a group turned by other than quarter turns the item lands within 1 px of the line.
- **With one value blocked, the items slide along the other axis of their container,** and match one axis of the screen only. An axis that the blocked value or Shift holds never snaps and has no line.
- **A resize snaps the dragged sides.** It looks for the handle movement that `resize` turns into a side on the target, so Shift, Alt/Option, rounding and the rules of 0011 stay in one place. Where none does (some turned items among several), that side does not snap. With kept proportions one side snaps, the nearer one, and not at all if the other dragged side would then move further than the snapping distance.
- **A frame turned by other than quarter turns does not snap when resized:** its sides are no horizontal or vertical lines. Moving it snaps its surrounding box.
- **Cmd or Ctrl held switches snapping off,** from a press or release of the key on. On a Mac, Ctrl + press is a right-click, so it starts no drag, on an item (as before) or on a handle; Ctrl pressed during a drag works there too. Cmd/Ctrl + wheel goes on zooming.
- **The Snap switch is a setting of the editor,** kept in `localStorage`, not of the dashboard.

**Rejected.**

- The snapping of Moveable or frameable (0008): each would need the items, their turns and the blocked values described a second time.
- Targets that follow live values.
- Rounding the targets before matching: a centre at half a pixel could then not be met exactly by a centre at half a pixel.
- Snapping a corner of an obliquely turned frame: it moves both of the frame's sizes to match one line.
