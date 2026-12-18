# Standard formula inputs

**Status: assumed throughout.** The [catalog](../../src/formula/standard-inputs.ts) records dashboard names, qualified names, control types, descriptions and sources. The types describe the values the editor should let a user enter (`integer`, `decimal`, `boolean`, `text`, `duration`, `date`), not exact CLR storage types or a guarantee that a game supplies a value. No SimHub binaries were inspected for this catalog.

## Names and coverage

**Assumed:** `[Rpms]` = `[DataCorePlugin.GameData.Rpms]`, per [OpenDash's Bindings notes][names]. Use the short form for shared `GameData` properties and keep other built-in names qualified. The [SimHub wiki][wiki-script] and older community inventory sometimes use `DataCorePlugin.GameData.NewData.*`; they help identify members but the catalog does not add a separate `NewData` alias. [#76](https://github.com/y-lohse/simhub-dash-editor/issues/76) implements the short-name rule; this catalog does not resolve names or define case or missing-value behavior.

The shared game data covers speed and RPM, car settings and driver inputs, fuel, timing and positions, flags, pit and session state, track and car information, motion and weather, tyres, brakes and damage. Shared here means the normalized namespace, not that every reader fills every field. The [OpenDash cross-game notes][readers] show, for example, that AC can use `PitLimiterOn` for pit lane presence and that tyre temperatures can be core or tread readings depending on the reader. A few useful scalar members of `BestLapOpponent` are included, not arbitrary leaderboard rows or functions.

The built-ins cover computed fuel statistics, persistent lap estimates, deltas and history, plus the game name, game state and wall clock. The tracker spells its namespace `PersistantTrackerPlugin`. Its [lap history][history] has ten slots, `PreviousLap_00` through `_09`, newest first, from the persistent car/track database rather than necessarily the current session. `_IsCurrentSession` is a numeric 0/1 and can be stale when the slot has no time. The `_DeltaToBest` suffix is the hidden synonym of `_DeltaToAllTimeBest`. The two [live deltas][live-delta] compare against best laps; the finished-lap deltas are not live comparisons to the previous lap.

There is no complete, versioned schema in the public sources. Remaining gaps include less common computed properties, nested opponent fields, version-dependent aliases, and properties missing or named inconsistently in the community exports. For example, the older list's `TyreTemp…Inner/Middle/Outer` spellings are not added alongside the `TyreTemperature…` spellings attested by Pitrig and the inventory. Truck-specific mappings and raw telemetry, custom expressions, system/device properties outside this selection, and third-party plugin properties are not cataloged. A property absent from the table is not necessarily unknown to SimHub.

## Sources

The source labels in the table point to these public references. Where a reference gives a name or converted value rather than a declared type, the control type is inferred from the property's meaning, related properties or another source. A null sample is not type evidence.

| Source | What it covers |
| --- | --- |
| SimHub wiki at `e44fc48` | [Dash Studio Bindings][wiki-bindings] explains the property picker and hiding game-specific properties; [NCalc scripting][wiki-script] shows property references and a persistent lap example. [Language basics][wiki-types] lists expression kinds, not a game-data schema. The wiki links display the current pages. |
| `OpenDash` at `94993d4` | [Format notes][names] for short names, units, computed fuel and tracker behavior; [cross-game notes][readers] for normalized fields and availability; [recorded traces][traces] for sample values and explicit duration/date tags. The recorder can round numeric values and labels asserted columns separately from recorded ones. |
| `iRaceDeck` | [Installed SimHub property reads][iracedeck] for speed, RPM, gear, yellow flag, current lap time, car model and spectating. |
| `Pitrig` | [Generic telemetry mappings][pitrig] for exact game-data names and the conversions used by its display, including tyre zones, brake temperatures, motion, lap/session and car fields. A display conversion does not necessarily preserve the original type. |
| `AZOM` | [Community telemetry list][azom] for numbered damage, pit, car/track, chassis and vehicle indicators. Its types describe the adapter's channels and sometimes differ from SimHub values. |
| `nosv1` | [Community property-name inventory][nosv1] for sector timing, tyre/brake aggregates and zones, car settings, filtered readings, motion and some best-opponent fields. It lists names rather than types. |
| `APR` | [APR DashSupport's property references][apr] for progress and finished-lap deltas and [lap estimate variants][apr-estimate]. Some names are only listed, so types for those are inferred. |
| `CarCluster` | [Community property examples][carcluster] for the qualified paused status and its numeric usage. |
| `SimHub WebHook` | [Community property list][webhook] for the game name (using its own `dcp` shorthand) and the [fuel tracking validity check][webhook-fuel]. |

## Type decisions and remaining uncertainty

- **Speed, RPM and gear:** iRaceDeck observed `SpeedKmh` as `199.84`, `Rpms` as `6936.0`, and `Gear` as plain text. Prefer decimal speed and RPM, and text gear (OpenDash records gear labels such as `N`), over AZOM's integer channels. Use decimal for related filtered readings and configured RPM limits to avoid losing fractional input where the exact type is not recorded.
- **Flags and status:** iRaceDeck observed `Flag_Yellow` as numeric `0`; OpenDash traces corroborate the six common `Flag_*` indicators as numeric. Use `integer` despite the [ProDrive community list][prodrive] describing them as booleans. Use the same numeric convention for pit, engine and DRS indicators observed that way, and provisionally for `ABSActive` and `TCActive`: AZOM's numeric channels and OpenDash's AC signal descriptions support 0/1 status more closely than Pitrig's conversion to a display boolean. Do not apply that convention to all switches: the traces show `PushToPassActive` as boolean, and iRaceDeck saw `Spectating` as `false`, despite AZOM listing it as integer. `Flag_Orange`, `IsSessionRestart` and the car-settings fuel switches have weaker type evidence. OpenDash records game-running as numeric `1`, so prefer integer over ProDrive's boolean for `GameRunning`; `GamePaused` follows CarCluster's numeric use. `Fuel_CurrentLapIsValidForTracking` is assumed boolean from its meaning and WebHook usage, which also accepts values it can convert.
- **Pedals and tyres:** use decimal for `Handbrake` because Pitrig consumes a numeric reading alongside the other pedals; AZOM uses a boolean channel there. OpenDash records fractional tyre wear and pressure, so use decimal controls, not AZOM's integer wear channels. For `ABSLevel`, `TCLevel` and `SectorsCount`, use integers because they represent discrete levels or counts even where a community adapter lists a floating-point channel.
- **Times and deltas:** use durations for lap, session and recorded sector times because the OpenDash traces distinguish `TimeSpan` from text and numbers; AZOM uses numeric channels for those. Treat the adjacent sector durations as the same kind pending samples. `IsInPitSince` is a fractional number in OpenDash's recordings despite AZOM listing it as boolean. Use decimal seconds for it and `LastPitStopDuration` (numeric zero in the samples, float in AZOM). Lap-history session-best deltas have fractional numeric samples; assume seconds and the same type for the adjacent all-time fields. APR's all-time finished-lap example casts to `double`, so assume decimal for both finished-lap deltas. The progress deltas and related lap-estimate variants follow the documented seconds and duration forms, respectively, pending direct samples. Use date for `CurrentDateTime`, which has a date/time trace tag.
- **Fuel:** `Computed.Fuel_Percent` is a percentage, not a 0–1 fraction. OpenDash reports that the separate `GameData.FuelPercent` mixes litres and gallons on a gallons profile ([OpenDash #993][fuel-percent]). Computed remaining laps can be fractional and remaining time is a duration. The consumption fields were recorded on a metric profile; the units of the lap consumption and `Fuel_LitersPerLap` on gallons profiles are not established here.

[wiki-bindings]: https://github.com/SHWotever/SimHub/wiki/Dash-Studio---Bindings#binding-editor-overview
[wiki-script]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting
[wiki-types]: https://github.com/SHWotever/SimHub/wiki/NCalc-scripting---Language-basics#values
[names]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#bindings
[history]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#the-previous-laps-are-the-lap-databases-not-the-sessions-2026-10-10-1011
[live-delta]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/simhub-dash-format.md#the-live-delta-to-the-last-lap-is-iracings-not-simhubs-2026-09-29-322
[readers]: https://github.com/xorob0/OpenDash/blob/94993d4aaf27704280799ded08a4bff6039b30cc/docs/research/sims.md#the-readings-game-by-game
[traces]: https://github.com/xorob0/OpenDash/tree/94993d4aaf27704280799ded08a4bff6039b30cc/traces
[fuel-percent]: https://github.com/xorob0/OpenDash/issues/993
[iracedeck]: https://github.com/iracedeck/iracedeck/blob/a4893a50047df99ca3605c4a92f9d44b1d3ac027/docs/superpowers/specs/2026-11-21-issue-1730-simhub-properties.md#what-the-installed-simhub-serves-measured-2026-11-21
[pitrig]: https://github.com/Pitrig/pitrig/blob/fe1871b1146bb31db907758ad53c4258453915dc/simhub/plugin/Pitrig.SimHub/Generated/TelemetryCatalog.g.cs#L580-L770
[azom]: https://github.com/giantorth/AZOM/blob/09e6d53ccb6fd95988a51328995d9033e28252e8/Data/Telemetry.json
[nosv1]: https://github.com/nosv1/SimHub/blob/95ec23519952a22eef24add7bc969a3cf45d737f/properties.txt
[apr]: https://github.com/teknologika/APR-Simhub-DashSupport/blob/65a610437aefacb564c5b781a8497c1a8842c00b/SimhubPlugin/Relative.cs#L736-L750
[apr-estimate]: https://github.com/teknologika/APR-Simhub-DashSupport/blob/65a610437aefacb564c5b781a8497c1a8842c00b/SimhubPlugin/CommonUsefulProperties.cs#L80-L88
[carcluster]: https://github.com/r00li/CarCluster/blob/4d26bd9fee3c428100d1c28391d5f56b83b72019/README.md#L148-L157
[webhook]: https://github.com/markhannon/SimHub-WebHook/blob/468e695a87c8fc11de713ab20f2360c28a62458c/Properties.json
[webhook-fuel]: https://github.com/markhannon/SimHub-WebHook/blob/468e695a87c8fc11de713ab20f2360c28a62458c/Get-SimHub-Data.ps1#L2277
[prodrive]: https://github.com/doooom-fast/prodrive-plugin/blob/a5698db7babba316f6b7063c6cfe480d6f3aeed5/src/agents/simhub-telemetry/telemetry-catalog.json
