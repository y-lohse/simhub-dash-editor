# 0024 — Rotating items

**Context.** An item is turned by dragging just outside a corner (#164). The corners already have resize handles, other items may lie right next to them, and CSS has no rotation cursor.

**Decision.**

- **The zone is a square of 20 screen pixels** outwards from each corner, turned with the item, at every zoom. It starts where the corner's resize handle is, or would be: the handle covers its first 5 px and wins there, which leaves 15 px beyond it. It lies outside the item, so a press on the item moves it as before, and the zones of a small item stay apart with its handles.
- **Only a drag turns.** A click, double-click or right-click in a zone is one on what lies under it. A drag that starts there turns the item, also over another item or where a selection box would start.
- **The angle follows the pointer around the centre** of the box as drawn, from where it was pressed, so nothing jumps. It is computed from the start of the drag: under half a degree the written value stays exactly, so does a missing key. Shift rounds the resulting angle, not the turn.
- **The angle is `Rotation` as written,** relative to the item's container. Container turns are rigid, so the pointer's turn is the same there.
- **A group's layout does not block turning,** as it places items by their unturned boxes (`docs/format/simhub-item-model.md`).
- **The cursor is our own,** an SVG arrow turned to the corner as it is on the screen.

**Rejected.**

- A handle above the item on a stalk: the owner asked for the corners.
- Zones that also take clicks, as resize handles do: a click next to the selected item would no longer select its neighbour.
