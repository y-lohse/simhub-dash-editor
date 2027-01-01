# 0030 — Preview pictures

**Context.** A dashboard's folder holds small pictures of its screens, which SimHub writes when it saves (`docs/format/package.md`, "Preview pictures"). After an edit they show an earlier version. The owner wants an export to redraw them, and a dashboard nobody changed to be exported as it was opened.

**Decision.**

- **All pictures are redrawn, or none.** When the open version is the one that was opened, its files are exported as they are, pictures included, whatever the test values, screen, mode or zoom. After any change every picture is redrawn. Undoing back to the opened version gives its pictures back, as undo returns the same package (0007).
- **They are made for the exported file** (`src/app/use-export.ts`), and for the user's own folder or file some time after the last change (0044). The open dashboard and its undo history keep the pictures that were opened, and so does the browser's record of a dashboard that is kept there only. The record says whether those pictures show an earlier version (`oldPictures`), so that an export after a reload still redraws them. A record saved before this has no such note: its pictures count as old when it has changes that were not exported.
- **A picture shows its screen in live mode with the current test values,** also while the canvas is in static mode: its background and foreground screens, the overlays that are triggered, its widgets. The editor's marks for what it cannot draw are left out.
- **A picture is of a frame the canvas showed** (`src/live/still-frame.ts`). The loop copies the live state just before its next frame. Each picture is computed from a copy of that copy, with the frame's time and test values, as if that frame had shown its screen. So the screen on the canvas looks the same in its picture, and no counter, timer, `changed()` or blinking goes on, in the picture or in the running dashboard. On other screens refresh limits do not hold back values from an earlier visit.
- **Only the dashboard's own file has pictures.** Those of a widget file, which SimHub does not write, follow a rename, a copy or a delete in the editor (0026) and are left out when the pictures are redrawn.
- **Drawn at full size, then scaled down,** which keeps thin lines and large images smooth.
- **Fonts and images are loaded for the pictures alone** and released after: an edit made meanwhile releases the canvas's.
- **A picture that cannot be made is dropped,** the opened one too, and one message says which screen has none. The export goes on. This happens when an SVG with a `foreignObject` keeps the browser from reading the canvas (0025). A font that is not in the package is no such case: the picture has the substitute the canvas shows.
- **The dashboard counts as exported just before the download starts,** once the file is made. Drawing takes a moment, so the export no longer ends within the click: marked afterwards, a page left right after the download would still ask about unexported changes the next time.
- **One export at a time.** A click while one is under way does nothing. An edit made meanwhile is not in the file and counts as not exported.

**Rejected.**

- Redrawing only the screens that changed: what a screen shows also depends on variables, widgets, layer screens, images and the dashboard's own settings, and the pictures of one dashboard would mix the editor's test values with SimHub's.
- Computing the pictures on the running live state: counters and timers would go on once more for each picture.
- Computing them on a fresh state: counters, timers and held values would start over, unlike the canvas.
- Copying the live state after the frame: counters would be one frame ahead of the canvas.
- `canvas.toBlob`: the browser runs it when the page is idle, which it hardly is at 60 frames a second.
- A progress message: exporting Revision Endurance after a change took 0.35 to 0.44 s from the click to the finished file, on a busy two-core machine.
