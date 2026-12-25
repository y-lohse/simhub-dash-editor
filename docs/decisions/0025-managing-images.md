# 0025 — One list of images over the files

**Context.** SimHub keeps one list of images per `.djson` file. The owner wants one for the dashboard, with the copying left to the editor. What names an image is in `docs/format/simhub-item-model.md`, "Keys that name an image".

**Decision.**

- **The list is read from the files, not stored** (`src/model/edit-images.ts`). Files that hold the same bytes under the same name (without regard to case) make one entry. Other bytes under that name make another, marked with its file. Nothing is merged or renamed by itself. `library:` names are SimHub's own and are left out.
- **A new image goes into the dashboard's file,** or into the shown file when it is dropped on the canvas or added from an item's list.
- **A file gets a copy when it comes to name an image it lacks:** picked in a list, carried by a pasted or moved item, or, after any edit, typed in a formula. The copy shares the bytes. Where the file has another image of that name, the copy is called `name 2`, and what brought it is renamed; a formula is not.
- **Only copies the editor made are removed,** on export, when nothing in their file names them. The mark is a symbol key on the descriptor, so the file says nothing about it: the browser's record lists the copies beside the files (0009). Once exported and opened again, a copy is an image like any other.
- **Deleting an image takes its name out of the settings that hold it,** as choosing "No image" does, so that a later image of that name does not turn up in them. Formulas stay as written, and the question says so.
- **Renaming rewrites settings, not formulas,** which are listed.
- **Names added or typed lose what Windows cannot have in a file name** and `None`, which SimHub writes for no image, and are numbered until no other entry has them, whatever the case.
- **A dropped SVG is only ever an `<img>`,** for the thumbnail and for the canvas, where `drawImage` draws it from its shapes at any size. The browser runs no script in such an image and loads nothing for it. An SVG with a `foreignObject` leaves the canvas unreadable to scripts, which the editor does not need.
- **Limits:** more than 4096 pixels on a side, or more than 5 MB, warns. Nothing is refused for its size.

**Rejected.**

- A store of images in the model, written into the files on export: every reader of a file would need it, and an unedited dashboard would have to be taken apart and put together again.
- A key in the descriptor to mark copies: SimHub's files would gain a key it does not know.
- Removing every unused image on export: it would change dashboards the user did not edit.
- Keeping the names of a deleted image in the items: they would warn until each was cleared by hand.
- An SVG inline in the page, or turned into a bitmap: the first runs what is in it, the second blurs.
