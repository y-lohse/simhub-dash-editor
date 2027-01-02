# 0020 — Adding items from the canvas

**Context.** A floating bar adds items by a click or a drag (#191). Where the item goes, what box it gets and what is left of it have more than one reasonable answer, and later ways of adding items should agree.

**Decision.**

- **The starting settings are one table** (`src/model/new-items.ts`), each value with its source. The values that are not SimHub's are chosen to be seen on a dark and on a light background.
- **New rectangles and buttons have no border, and ellipses no outline.** Their fills show the shapes; a border or outline can be added in Properties.
- **A click centres the default size on the point.** A movement under 4 CSS pixels is a click.
- **A drag draws in whole pixels of the item's container,** at least 1 × 1, along the container's axes. Both corners snap (0016); in a container turned by other than quarter turns nothing does.
- **The item goes in front, in the container the selection is in:** the one entered by double-click, or the one of an item chosen in the list.
- **A locked container gets nothing** (0010: a lock holds what is in it). The item goes into the closest container out that has no lock, or onto the screen, and a notice says so. Added inside, it could not be typed in, moved or deleted.
- **A group that lines up its items places it,** at the end of the row or column, whatever box was drawn.
- **A widget placed by a click takes its file's size** (`AutoSize`); a drawn one keeps the box drawn.
- **A new text takes the first font in Properties,** on a widget’s canvas too. With no usable dashboard font it keeps the table’s `Segoe UI`.
- **A new text left empty stays,** as any emptied text does. It is selected, listed, and one undo step away from gone.
- **An image without a picture is marked by the editor's own layer,** not by the renderer: SimHub draws nothing there.

**Rejected.**

- Removing an empty new text: an item the user has drawn would vanish, and the step to undo with it.
- Adding into a locked container, or refusing to add: the first gives an item that cannot be worked on, the second a drag that does nothing.
