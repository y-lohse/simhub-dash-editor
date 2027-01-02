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

## Start from a user's dashboard

Copy the entire folder (including sidecars, fonts and widgets) or the archive to a separate working location. Keep the folder name inside its new parent. Establish the baseline with `show`, `check` and live pictures. Ask which parts to keep. To make a variant within the same dashboard, duplicate a screen and target its new name explicitly. Duplicating the screen doesn't isolate shared variables or widget files.

Omit `create`. For a change like “make the reds match”, inventory each screen and widget. Distinguish fixed fills, outlines, text, scale stops, formula branches and pixels baked into pictures. Change only the intended uses; don't flatten a live warning into a permanent red. For a font change, check the bundled family, weight and widest text again. Compare the same frames before and after. Keep a requested variant separate from the original.
