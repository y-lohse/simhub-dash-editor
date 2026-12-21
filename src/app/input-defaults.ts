export interface NumberRange {
  readonly min: number;
  readonly max: number;
}

export interface InputDefault {
  readonly range?: NumberRange;
  readonly start?: number | string;
}

/** The slider range of a number input without its own entry below. */
export const DEFAULT_NUMBER_RANGE: NumberRange = { min: 0, max: 100 };

const gameData = 'DataCorePlugin.GameData.';
const percent: InputDefault = { range: { min: 0, max: 100 } };
const fraction: InputDefault = { range: { min: 0, max: 1 } };

// Percent and 0–1 ranges, and the gear's neutral label, follow each input's description in
// src/formula/standard-inputs.ts. Speed, engine speed and fuel bounds are typical race-car values
// (fuel: an endurance GT tank holds about 120 l): an editor choice, not a SimHub fact.
export const INPUT_DEFAULTS: ReadonlyMap<string, InputDefault> = new Map([
  [`${gameData}SpeedKmh`, { range: { min: 0, max: 400 } }],
  [`${gameData}SpeedMph`, { range: { min: 0, max: 250 } }],
  [`${gameData}Rpms`, { range: { min: 0, max: 10000 } }],
  [`${gameData}Gear`, { start: 'N' }],
  [`${gameData}Fuel`, { range: { min: 0, max: 120 } }],
  [`${gameData}Throttle`, percent],
  [`${gameData}Brake`, percent],
  [`${gameData}Clutch`, percent],
  [`${gameData}FuelPercent`, percent],
  [`${gameData}CarSettings_RPMShiftLight1`, fraction],
  [`${gameData}CarSettings_RPMShiftLight2`, fraction],
  [`${gameData}Position`, { range: { min: 1, max: 60 }, start: 1 }],
]);
