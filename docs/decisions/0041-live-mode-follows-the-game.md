# 0041 — Live mode follows the game

**Context.** A screen used to be chosen automatically while a switch was on. The owner did not know what the switch or its mark in the list of screens meant (#274).

**Decision.**

- **Live mode follows the game, static mode does not.** The editor always simulates driving, even for dashboards saved with another game state. Pick another screen in the list, opening the widget first for a screen inside it. A canvas shows the screen SimHub would, or for an opened widget (0023) the screen its copy shows.
- **A screen picked by hand is held,** as is one just added or duplicated. It is let go when the screen SimHub would show becomes another one by identity, for example when a test value changes an on/off formula. A widget file opened without an item then leaves for the dashboard.
- **Edits are not the game.** A change of SimHub's screen that comes with a new version of the dashboard is taken as the new one to compare with, and nothing moves. Editing a screen's settings holds the screen on the canvas, so that a role or an on/off formula cannot take away what is being edited.
- **Nothing changes under a drag or a field being typed in.** The canvas shows the screen it had when that began, and follows when the button is let go or the field left. Test values are the exception: they play the game, so typing or dragging a slider there switches the screen at once.
- **Static mode forgets changes:** going back to live, a picked screen stays and a canvas that followed goes on following.

**Rejected.**

- Keeping the switch or a "follow again" button: agreed otherwise with the owner.
- Comparing screen numbers: adding or reordering screens would count as the game changing screen.
- Letting go on any new computation of the choice: it is made every frame.
