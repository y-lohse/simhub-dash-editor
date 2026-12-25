# 0034 — Turning items into a widget

**Context.** Selected items move into a new widget file, and one widget item takes their place (#201). Nothing is to change on screen, and what a formula reads is not the same in a widget: it has its own variables, size, screen, copy numbers and stored values.

**Decision.**

- **The dialog that asks for the name says beforehand what may change,** and creates the widget all the same: undo gives everything back in one step. Two lists: what may look different, and the formulas that may give something else. It says nothing when all stays.
- **What a formula takes from its dashboard is passed.** Each variable that a formula of the items reads becomes a variable of the widget, under the same name and once. The widget's own formula for it is empty. A variable read only by another variable needs none: the item passes the result.
- **A call is replaced by such a variable only where that is exact:** `dashboardwidth()`, `dashboardheight()`, `activescreenname()`, `repeatindex()` of a layer around the items, and `getvalue` with a written key and fallback whose value is set outside the items, but not by an item between them. Passing the call, rather than writing its value of now, follows later changes. All other text stays, to the character.
- **Listed, and left alone:** JavaScript, syntax errors, computed names that could be a variable's, `repeatindex` when the layer it means depends on a formula, `getvalue` and `setvalue` that share a key with the rest in another way. `dashboarddirectory()` is not: both files are in one folder.
- **The widget is the outline of the items,** hidden ones and copies of layers included, in whole pixels, transparent, shown at its natural size. More than 8192 pixels, or nothing drawn, is refused.
- **Items keep their coordinates when a formula sets `Left` or `Top` of one:** they go into a group in the widget whose corner is where their old container's was. What a formula puts outside the outline is cut off, as by a group (0019), and the dialog says so.
- **An item between the selected ones ends up behind all of them.** The dialog says so when it overlaps one it was in front of, or a formula places either.
- **In a repeated layer only the first copy keeps the items,** as SimHub draws no widget in the others. The dialog says so, and to turn the layer itself into a widget, which keeps every copy.
- **Locks** follow grouping (0019): locked items stay behind. A group that lines up its items places the new one as one item. Unsupported items go along with their JSON, in which formulas are rewritten too (0017).
- **Images come along as copies** (0025), those too that a formula can only name by computing: `'gear' + [Gear]` brings every image whose name starts with “gear”, `[Name]` all of them. These stay on export although nothing writes their names.
- **A widget among the items stays one.** The new name cannot be one that items already ask for, so no widget ends up in itself.
- **The items keep their identities, but their live values start over,** as they belong to the new item's copy of the widget: timers, `changed()`, and values stored by formulas. Dashboard variables go on.

**Consequences.** Where the widget's edge runs along the edge of an item that is turned or between two device pixels, that edge is a little softer, as in a group.

**Rejected.**

- Refusing what may change: often it does not matter, and undo is one step.
- Writing `(formula) - 120` for a place: it fails where the formula gives a text, which SimHub reads as a number.
- One widget item per copy of a repeated layer: it takes the user's layer apart, and a formula on `Repetitions` could not be kept.
- Moving the live values along: every memory would need a new key, in step with the first frame, and back on undo (0007).
