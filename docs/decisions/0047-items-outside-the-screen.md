# 0047 — Items outside the screen

**Context.** SimHub cuts items off at the screen's edge, and the editor's canvas did too. The owner wants what lies outside to stay visible while editing, and the area around the screen to be recognisable (#315).

**Decision.**

- **A second canvas has the outside** (`src/renderer/draw-outside.ts`). The screen's own canvas still ends at the edge and is drawn as before, as are the preview pictures and `npm run render`. The second one is only as large as the items that reach outside, draws only those, and nothing at all when there are none.
- **It is faded to 60 % once, after everything is drawn,** so that overlapping items do not show through each other. What lies inside the screen is cleared from it.
- **Items only.** The backgrounds of the dashboard and the screen end at the edge. Groups and widgets go on cutting off what they hold.
- **Each canvas keeps its own pictures of blurred items** (0037), as an item is cut differently on each.
- **What is seen can be clicked,** so the screen's edge no longer cuts off clicks and box selection. Trying buttons (0043) still ends at the edge, as in SimHub. An item wholly outside is still no target for snapping (0016).
- **The pattern is the area's CSS background,** and the screen's canvas has the plain colour behind it, for a see-through dashboard.

**Rejected.**

- One canvas over the whole area: every frame clears, draws and fades all of it, also when nothing lies outside. Drawing Revision Endurance took 2.5 times as long fitted, and 6 times at 25 %.
- Fading each item by its opacity: items that overlap outside would show through each other.
