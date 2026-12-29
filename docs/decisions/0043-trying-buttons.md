# 0043 — Trying buttons on the live canvas

**Context.** A separate Preview mode only added two things to live mode: pressing the dashboard's buttons, and hiding the panels, which collapse one by one anyway. The owner found the mode useless (#275).

**Decision.**

- **No mode. Holding B in live mode lends the pointer to the buttons:** it selects, moves, draws and outlines nothing, and the selection stays. Ctrl/Cmd, Shift, Alt and Space already have a use on the canvas. B does nothing in static mode, a text field, a menu or a dialog, or while the mouse button is down.
- **It ends on any sign that the release may be lost:** the window loses the focus, the browser's own menu opens, or Ctrl, Cmd or Alt goes down (a Mac reports no release of a letter while Cmd is down). A held button is released with it.
- **Toggles stay on until another dashboard is opened,** also through static mode, which does not draw them. Nothing of them is written.

**Rejected.**

- Forgetting toggles when B is let go: a toggle switched to see its effect would be gone at once.
