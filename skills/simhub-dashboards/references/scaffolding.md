# From a brief to a dashboard

Turn “I miss shifts” into a decision: which gear am I in, how close is the limit, when should I shift? Ask for the actual shift point per car or gear. A percentage of maximum RPM is a design example, not a shift recommendation. Sketch the most important state first, including its longest text. Pick inputs and units, then decide which changes need a new screen and which need only `Visible` on a layer.

## Start empty

Here the driver wants a gear number and a dot travelling over it as revs rise. At 90% the dot turns red. Start with one Main screen. Use a fresh path in a scratch directory, outside the user's dashboard. Save this complete batch as `gear-and-revs.json`:

```json
[
  {"op":"create","name":"Shift","width":480,"height":272},
  {"op":"addVariable","name":"RevFraction","formula":"if([MaxRpm] > 0, min(1.0, max(0.0, [Rpms] / [MaxRpm])), 0)"},
  {"op":"addVariable","name":"Angle","formula":"[variable.RevFraction] * 3.14159265"},
  {"op":"addItem","kind":"RectangleItem","name":"Panel","width":480,"height":272},
  {"op":"set","item":"Panel","setting":"BackgroundColor","value":"#FF101820"},
  {"op":"addItem","kind":"TextItem","name":"Gear","top":88,"width":180,"height":172},
  {"op":"align","items":["Gear"],"alignment":"centre"},
  {"op":"set","item":"Gear","setting":"HorizontalAlignment","value":1},
  {"op":"set","item":"Gear","setting":"FontSize","value":132},
  {"op":"set","item":"Gear","setting":"TextColor","value":"#FFFFFFFF"},
  {"op":"set","item":"Gear","setting":"Text","formula":"[Gear]"},
  {"op":"addItem","kind":"EllipseItem","name":"Marker","left":70,"top":170,"width":40,"height":40},
  {"op":"set","item":"Marker","setting":"EllipseThickness","value":0},
  {"op":"set","item":"Marker","setting":"Left","formula":"220 - 150 * cos([variable.Angle])"},
  {"op":"set","item":"Marker","setting":"Top","formula":"170 - 150 * sin([variable.Angle])"},
  {"op":"set","item":"Marker","setting":"FillColor","formula":"if([variable.RevFraction] >= 0.9, '#FFFF4040', '#FF60EAC0')"}
]
```

```sh
simdash run Shift gear-and-revs.json --dry-run
simdash run Shift gear-and-revs.json
```

Use this scratch build for the [formula walkthrough](formulas.md). For your own design, prototype variables on a disposable dashboard, then include their definitions before the bindings in the final batch. Check and inspect live pictures before applying the batch to the real destination. A creation needs a missing path; don't rerun `create` on the scratch result.

## Screens, overlays and widgets

This batch continues the scratch `Shift` dashboard. Its Main screen stays for driving, a new one is for the pits, and the overlay covers either when fuel runs low. The `Bar` widget is used twice with other values. Save it as `states.json`:

```json
[
  {"op":"setScreen","screen":"Main","setting":"PitScreen","value":false},
  {"op":"addScreen","name":"Pits"},
  {"op":"setScreen","screen":"Pits","setting":"InGameScreen","value":false},
  {"op":"setScreen","screen":"Pits","setting":"IdleScreen","value":false},
  {"op":"addScreen","name":"Low fuel"},
  {"op":"setScreen","screen":"Low fuel","setting":"Kind","value":"overlay"},
  {"op":"setScreen","screen":"Low fuel","setting":"OverlayTriggerExpression","formula":"[Fuel] < 5"},
  {"op":"addItem","screen":"Low fuel","kind":"RectangleItem","name":"Alert","width":480,"height":24},
  {"op":"set","screen":"Low fuel","item":"Alert","setting":"BackgroundColor","value":"#FFFF4040"},
  {"op":"addWidget","name":"Bar","width":200,"height":24},
  {"op":"setFile","widget":"Bar.djson","setting":"BackgroundColor","value":"#FF26323C"},
  {"op":"addVariable","widget":"Bar.djson","name":"Share","formula":"0.5","flags":{"OverrideWithParentDashboardVariableWhenAvailable":true}},
  {"op":"addItem","widget":"Bar.djson","kind":"RectangleItem","name":"Fill","width":200,"height":24},
  {"op":"set","widget":"Bar.djson","item":"Fill","setting":"BackgroundColor","value":"#FF60EAC0"},
  {"op":"set","widget":"Bar.djson","item":"Fill","setting":"Width","formula":"200 * min(1.0, max(0.0, [variable.Share]))"},
  {"op":"addItem","screen":"Pits","kind":"WidgetItem","name":"Fuel bar","left":20,"top":100},
  {"op":"set","screen":"Pits","item":"Fuel bar","setting":"FileName","value":"Bar.djson"},
  {"op":"set","screen":"Pits","item":"Fuel bar","setting":"Variables.Share","formula":"[Fuel] / 60"},
  {"op":"addItem","screen":"Pits","kind":"WidgetItem","name":"Rev bar","left":260,"top":100},
  {"op":"set","screen":"Pits","item":"Rev bar","setting":"FileName","value":"Bar.djson"},
  {"op":"set","screen":"Pits","item":"Rev bar","setting":"Variables.Share","formula":"[variable.RevFraction]"}
]
```

```sh
simdash run Shift states.json
simdash show Shift
simdash render Shift --game-state inPits --set Fuel=30 --set MaxRpm=8000 --set Rpms=2000 --out pits
simdash render Shift --game-state driving --set Gear=4 --set Fuel=3 --out low-fuel
```

- Give every game state a screen: take a role away only where another screen has it. Render each state **without** `--screen`, or the picture doesn't show what the game would pick.
- `Kind` comes before what depends on it: a trigger needs an overlay, `BackgroundScreen` needs a screen of kind `background`. A screen with a background screen doesn't draw its own background.
- A new widget has an opaque black background; use `setFile` for another colour or `#00FFFFFF`. Name what differs between its copies as a variable with the override flag, and pass it as `Variables.NAME`.
- For items that are already placed, `{"op":"itemsToWidget","items":["Panel","Gear"],"name":"Gear panel"}` keeps them where they are and passes what they read. Read its warnings: what a formula moves outside the area the items take now is cut off, and a formula may compute something else inside a widget.

## Start from a user's dashboard

Copy the entire folder (including sidecars, fonts and widgets) or the archive to a separate working location. Keep the folder name inside its new parent. Establish the baseline with `show`, `check` and live pictures. Ask which parts to keep. To make a variant within the same dashboard, duplicate a screen and target its new name explicitly. Duplicating the screen doesn't isolate shared variables or widget files.

Omit `create`. For a change like “make the reds match”, inventory each screen and widget. Distinguish fixed fills, outlines, text, scale stops, formula branches and pixels baked into pictures. Change only the intended uses; don't flatten a live warning into a permanent red. For a font change, check the bundled family, weight and widest text again. Compare the same frames before and after. Keep a requested variant separate from the original.
