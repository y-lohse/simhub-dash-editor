# SimHub DashStudio item model — editor scope reference

**Status of these facts:** everything below is **assumed** — taken from the sources listed, not yet verified by this project. OpenDash's notes are themselves verified against decompiled SimHub 9.12.6 and a test VM, so they are the strongest source. When this project verifies or contradicts a fact, mark it inline as **verified** (with how) or correct it.

Sources (Dec 2026):
- OpenDash `docs/research/simhub-dash-format.md` + `packages/generator/src/model.ts` (MIT, verified against decompiled SimHub 9.12.6 and a Windows test VM) — https://github.com/xorob0/OpenDash
- SimHub wiki, Dash Studio Bindings — https://github.com/SHWotever/SimHub/wiki/Dash-Studio---Bindings
- OESimRacing toolbox transcription (SimHub 9.11.22) — https://oesimracing.com/simhub/custom-dash

## File format essentials
- `.simhubdash` = zip of a folder: `<name>.djson` (scene graph JSON), `.djson.metadata`, `.djson.ressources` (zip of images), `.djson.png` thumbnail, `_SHFonts/*.ttf`, extra `.djson` widgets.
- Items are polymorphic: `"$type": "SimHub.Plugins.OutputPlugins.GraphicalDash.Models.<X>, SimHub.Plugins"` — must be the FIRST key.
- Colours `#AARRGGBB` (alpha first). Layout absolute: `Left`, `Top`, `Width`, `Height` in base-resolution px (`BaseWidth`/`BaseHeight`); SimHub scales to the display.
- Dashboard → `Screens[]` → `Items[]`; `Layer` holds `Childrens[]` with absolute coords.
- SimHub watches `DashTemplates/` — a folder written there is listed ~2 s later (no restart). Fonts need a restart.

## Bindings
```json
"Bindings": {
  "Text": { "Formula": { "Expression": "format([SpeedKmh],'0')" }, "FormatString": "0", "Mode": 2 },
  "BackgroundColor": { "Formula": { "Expression": "[Rpms]/[MaxRpm]" },
     "StartColor": "#FF00FF00", "StartColorValue": 0, "EndColor": "#FFFF0000", "EndColorValue": 1,
     "EnableMiddleColor": false, "Mode": 4 }
}
```
- Mode 2 = formula; Mode 4 = formula → colour gradient (Color properties only).
- Target = CLR property name resolved by reflection. **Misspelt target = silent no-op.**
- Bindable types: `string`, `int`, `double`, `bool`, `Color`, `Brush`. **Enums are not bindable** (FontWeight, alignment, wrapping).
- `Font`, `CharWidth` are marked NoBinding (work if hand-written; treat as unsupported).
- Sub-objects with their own `Bindings`: `BorderStyle` (BorderColor, BorderTop/Bottom/Left/Right, Radius*), `TextPadding` (Padding*). Item-level `BorderColor` does nothing.
- Evaluated every frame (10 Hz free, up to 60 Hz licensed). `Visible` evaluated first; hidden items skip other bindings.
- Throwing binding → empty/unchanged, logged once, muted 30 s. Infinity into a number throws.
- NCalc dispatches on name AND arity; wrong arity = silent empty result.

## Common properties (DrawableItem — every item)
| Property | Type | Bindable | Notes |
|---|---|---|---|
| Left, Top, Width, Height | double | ✅ | absolute px |
| Rotation | double | ✅ | degrees clockwise about centre (decompiled; centre inferred) |
| Visible | bool | ✅ | |
| Opacity | double | ✅ | 0–100 |
| BackgroundColor | Color | ✅ (+gradient) | painted behind content |
| BlinkEnabled / BlinkDelay / BlinkPhasisInverted | bool / int / bool | ✅ | half-period ms, default 250 |
| BorderStyle.* | sub-object | ✅ | colour, per-side widths, per-corner radii |
| Name, IsFreezed, RenderingSkip, MinimumRefreshIntervalMS | — | — | editor/perf |

## Item types
| Type | Specific properties (bindable unless noted) | Editor need |
|---|---|---|
| **TextItem** | Text (+FormatString), TextColor, FontSize, Font (no-bind), FontWeight/FontStyle/HAlign/VAlign/wrap (enums, static), TextPadding.*, UseMonospacedText + CharWidth/SpecialCharsWidth/SpecialChars | core |
| **RectangleItem** | BorderStyle (radii → rounded rects/pills) | core |
| **EllipseItem** | FillColor, EllipseColor (stroke), EllipseThickness | core |
| **ImageItem** | Image (name of embedded asset, string → swappable by binding), AutoSize/AutoSizeScale. Stretches to box. No tint. | core |
| **Layer** | Visible/Opacity/Blink/Rotation for the group; Repetitions + RepeatTopOffset/RepeatLeftOffset, children use `repeatindex()` | core (group + repeater) |
| **LinearGaugeItem** | Value, Minimum, Maximum, GaugeColor, AlternateGaugeColor, UseAlternateStyle; orientation, alignment, Steps (segments), optional GaugeImage | core |
| **WidgetItem** | FileName (another .djson), InitialScreenIndex (bound = live page switch), Variables passed in | phase 2 (components) |
| **ChartItem** | CurrentValue, ChartEnabled, LineColor; Min/Max, PointsCount | phase 2 |
| **ImageFromFileItem / ImageFromUrlItem** | ImagePath / ImageUrl (string) | phase 2 |
| **DialGaugeItem**, Arc gauge, Shift light, LEDs (IntegratedLedItem), Outlined text, Toggle image, Linear gradient (GradientItem), GroupItem (stacking layout), Button | not yet mapped in detail | later / mostly replicable with core items |
| RadarItem, GeneratedStaticMapItem, dynamic map, ETS2 map, WebPage, Video, Media cover, Screen capture | game-data/system driven | placeholder box only |

## Dashboard-level
- **Screens**: name, roles (InGame/Idle/Pit), `ScreenEnabledExpression`, background colour. Navigation via NextScreen/PreviousScreen actions.
- **Dashboard variables**: named NCalc values `[variable.X]`, evaluated in order each frame; self-reference reads last frame's value (stateful); `EvaluateBeforeScreenRoles`, `EvaluateOnlyOnce`.
- Images: `Images[]` descriptors (Name, Extension, Width, Height, Length, MD5) + bytes in `.ressources` zip.
- Fonts: single family name per item, no fallback, no letter-spacing. Avoid family names containing Condensed/Narrow/etc. (WPF folds them).

## Things SimHub can't do (editor should not offer them)
Vector paths, boolean ops, gradients on shapes (except GradientItem), drop shadows/blur, letter-spacing, image tinting, text on path, auto-layout (except GroupItem stacking), per-run text styling.
