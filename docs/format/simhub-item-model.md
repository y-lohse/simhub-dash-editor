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
| BlinkEnabled / BlinkDelay / BlinkPhasisInverted | bool / int / bool | ✅ | half-period ms, default 250. `int` is **assumed** (OpenDash); the corpus writes `BlinkDelay` as `800.0`, like a double |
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

## Serialisation details the model relies on
"Corpus" below means `Revision Endurance/source/` in https://github.com/y-lohse/simhub-dash at commit `19c9597` (written by SimHub 9.10.15; five `.djson` files, 92 items).

- **Verified** (corpus, all 92 items): `$type` is the first key of every item. The root object of a `.djson` has no `$type`.
- **Verified** (corpus, every object in every `.djson` and the `.metadata`): no key is integer-like (`"0"`, `"12"`), so JavaScript's object key order equals the file's.
- **Verified** (corpus): SimHub 9.10.15 omits some default-valued keys and writes others. Omitted unless non-default: `Opacity` (absent on all 92 items), `BlinkEnabled` (present only as `true`), `BlinkDelay` (present only as `800.0`), `IsFreezed` (present only as `true`), `FontWeight` (present only as `"Bold"`). Always written (on every item that has them): `Visible`, `BlinkPhasisInverted`, `RenderingSkip`, `MinimumRefreshIntervalMS`, `Repetitions` (`0` on every layer). So absence of a key is read as "default" (**assumed**, consistent with the samples), and presence does not mean "non-default".
- **Verified** (corpus): doubles are written with a decimal point (`"FontSize": 99.0`), ints without (`"BorderTop": 2`). `JSON.parse` cannot keep that difference. **Assumed**: SimHub (Json.NET) reads `99` into a double property; OpenDash writes whole numbers that way and its packages load.
- **Verified** (corpus, 12 layers): a `Layer` has no `Left`/`Top`/`Width`/`Height`/`BackgroundColor`.
- **Verified** (corpus, `Revision Endurance.djson`, item `stint`): `GradientItem.Color` is a WPF brush serialised as an object, e.g. `{"LinearGradientBrush": {"@StartPoint": "0.6,0", "@EndPoint": "1,0", "@Opacity": "0.65…", "LinearGradientBrush.GradientStops": {"GradientStop": [{"@Color": "#FF0EBD42", "@Offset": "0"}, …]}}}`.
- **Verified** (corpus): `GroupItem` carries `ChildsPositioning`, `ChildsPositioningAlignment`, `ChildAlignmentHorizontal`, `ChildAlignmentVertical` (numbers), `GroupPadding`, `ChildsMargin` (objects, `{}` in every sample) and `Childrens`.
- **Verified** (corpus): the `<name>.djson.metadata` sidecar is a JSON object with the same keys as the dashboard's `Metadata` plus `Category`, `Description`, `Author` (all `null` there). Widget `.djson` files have no `.metadata` sidecar; some have a `.carclasses` (`Setting`, `Timing Row`) and some have no sidecar at all (`Brake Indicator`, `Tyre Indicator`). A `.carclasses` can exist without a matching `.djson` (`AMS2 GT3.djson.carclasses`).
- **Verified** (corpus, `Revision Endurance.simhubdash`): package layout — zip entry names are prefixed with the folder name and use `\` as separator (`Revision Endurance\_SHFonts\JetBrainsMono-VariableFont_wght.ttf`). The package also holds files outside the listed sidecars (`JavascriptExtensions\sample.js`).
- **Verified** (corpus): binding keys seen are `Formula`, `Mode` (always `2` there) and `FormatString`; `BorderStyle` holds its own `Bindings` (`BorderColor`).
- **Assumed** (OpenDash `model.ts`/`serialize.ts`): `TextItem` `HorizontalAlignment`/`VerticalAlignment` are numbers 0/1/2 = left-top/centre/right-bottom; `LinearGaugeItem` `GaugeOrientation` 0 horizontal / 1 vertical and `GaugeAlignment` 0 start / 1 centre / 2 end. The corpus confirms the alignments are numbers 0–2, not their meaning.

### Defaults of omitted keys
Only these are in `src/model/defaults.ts`; any other omitted key has an unknown default.

| Key | Default | Status and source |
|---|---|---|
| `Opacity` | 100 | **assumed** — OpenDash notes: decompiled `ShouldSerialize*` (SimHub 9.12.6) |
| `BlinkDelay` | 250 | **assumed** — same |
| `TextItem.CharWidth` | 40 | **assumed** — same |
| `TextItem.SpecialCharsWidth` | 20 | **assumed** — same |
| `Rotation` | 0 | **assumed** — OpenDash `serialize.ts`: `DefaultValueHandling.IgnoreAndPopulate`, omitted when 0 |
| `BlinkEnabled`, `BlinkPhasisInverted` | false | **assumed** — OpenDash writes them only when true; corpus writes `BlinkEnabled` only as `true` |
| `Layer.Repetitions`, `Layer.RepeatLeftOffset` | 0 | **assumed** — OpenDash writes them only when repeating / non-zero |
| `Layer.RepeatTopOffset` | 30 | **assumed** — OpenDash `serialize.ts`: "SimHub's own default is 30" |
| `ImageItem.AutoSizeScale` | 1 | **assumed** — OpenDash `serialize.ts`: "SimHub's own default" |
| `BorderStyle` widths and radii | 0 | **assumed** — OpenDash's serialiser omits zero widths and radii |

Not included because the sources disagree: `TextItem.SpecialChars` — OpenDash's notes say `.,:`, its serialiser says SimHub 9.12.6's default is `.,:;`.

## Things SimHub can't do (editor should not offer them)
Vector paths, boolean ops, gradients on shapes (except GradientItem), drop shadows/blur, letter-spacing, image tinting, text on path, auto-layout (except GroupItem stacking), per-run text styling.
