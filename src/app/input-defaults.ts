export interface SliderRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** How a number is set: an on/off switch for 0 and 1, a slider, or only the number field. */
export type NumberControl =
  | { readonly kind: 'switch' }
  | ({ readonly kind: 'slider' } & SliderRange)
  | { readonly kind: 'field' };

const gameData = 'DataCorePlugin.GameData.';
const computed = 'DataCorePlugin.Computed.';
const tracker = 'PersistantTrackerPlugin.';

const onOff: NumberControl = { kind: 'switch' };
/** For a number without a sensible range: an unknown unit, or a total without an upper bound. */
const field: NumberControl = { kind: 'field' };
const slider = (min: number, max: number, step = 1): NumberControl => ({
  kind: 'slider',
  min,
  max,
  step,
});

const percent = slider(0, 100);
const fraction = slider(0, 1, 0.01);
const speedKmh = slider(0, 400);
const speedMph = slider(0, 250);
// Formula 1 engines pass 15 000 rpm.
const rpm = slider(0, 20000, 50);
const torque = slider(0, 4000, 10);
const boost = slider(0, 5, 0.05);
// Litres; an endurance GT tank holds about 120 l.
const fuel = slider(0, 150, 0.1);
const fuelPerLap = slider(0, 20, 0.1);
const laps = slider(0, 100);
const sectors = slider(0, 10);
const delta = slider(-10, 10, 0.01);
const pitSeconds = slider(0, 180, 0.1);
const assistLevel = slider(0, 12);
const cars = slider(0, 60);
const trackMetres = slider(0, 26000);
const linearAcceleration = slider(-50, 50, 0.1);
// psi, from a GT car's 27 to a truck's 120; bar values sit at the low end.
const tyrePressure = slider(0, 150, 0.1);
// Temperatures are in °C.
const airTemperature = slider(-20, 60);
const roadTemperature = slider(-20, 80);
const waterTemperature = slider(0, 150);
const oilTemperature = slider(0, 180);
const tyreTemperature = slider(0, 200);
const brakeTemperature = slider(0, 1200);

const wheels = ['FrontLeft', 'FrontRight', 'RearLeft', 'RearRight'];

const under = (prefix: string, names: readonly string[], control: NumberControl) =>
  names.map((name): [string, NumberControl] => [`${prefix}${name}`, control]);
const game = (control: NumberControl, ...names: string[]) => under(gameData, names, control);

// Every standard number input has its entry. The ranges are the editor's choice, not SimHub facts.
export const INPUT_CONTROLS: ReadonlyMap<string, NumberControl> = new Map([
  ...game(speedKmh, 'SpeedKmh', 'FilteredSpeedKmh', 'MaxSpeedKmh'),
  ...game(speedMph, 'SpeedMph', 'FilteredSpeedMph', 'MaxSpeedMph'),
  // The selected unit may be either of the two.
  ...game(speedKmh, 'SpeedLocal', 'FilteredSpeedLocal', 'MaxSpeedLocal'),
  ...game(slider(0, 130), 'PitLimiterSpeed'),
  ...game(rpm, 'Rpms', 'FilteredRpms', 'MaxRpm', 'CarSettings_MaxRPM'),
  ...game(rpm, 'CarSettings_MinimumShownRPM', 'CarSettings_RedLineRPM'),
  ...game(rpm, 'CarSettings_CurrentGearRedLineRPM'),
  ...game(percent, 'CarSettings_RedLineDisplayedPercent'),
  ...game(percent, 'CarSettings_CurrentDisplayedRPMPercent'),
  ...game(fraction, 'CarSettings_RPMShiftLight1', 'CarSettings_RPMShiftLight2'),
  ...game(slider(0, 18), 'CarSettings_MaxGears'),
  ...game(onOff, 'CarSettings_RPMRedLineReached', 'EngineIgnitionOn', 'EngineStarted'),
  ...game(torque, 'EngineTorque', 'MaxEngineTorque'),
  ...game(slider(0, 10, 0.1), 'OilPressure'),
  ...game(oilTemperature, 'OilTemperature'),
  ...game(waterTemperature, 'WaterTemperature'),
  ...game(airTemperature, 'AirTemperature'),
  ...game(roadTemperature, 'RoadTemperature'),
  ...game(boost, 'Turbo', 'MaxTurbo'),
  ...game(percent, 'TurboPercent', 'Throttle', 'Brake', 'Clutch', 'Handbrake'),
  ...game(slider(0, 100, 0.1), 'BrakeBias'),
  ...game(onOff, 'ABSActive', 'TCActive', 'DRSAvailable', 'DRSEnabled', 'PitLimiterOn'),
  ...game(assistLevel, 'ABSLevel', 'TCLevel'),
  ...game(percent, 'ERSPercent'),
  ...game(field, 'ERSStored'),
  ...game(fuel, 'Fuel', 'MaxFuel', 'CarSettings_MaxFUEL'),
  ...game(percent, 'FuelPercent'),
  ...game(slider(0, 10, 0.1), 'CarSettings_FuelAlertLaps'),
  ...game(slider(0, 100, 0.1), 'InstantConsumption_L100KM'),
  ...game(slider(0, 60, 0.1), 'InstantConsumption_MPG_UK'),
  ...game(slider(0, 50, 0.1), 'InstantConsumption_MPG_US'),
  ...game(laps, 'CurrentLap', 'CompletedLaps', 'RemainingLaps', 'TotalLaps'),
  ...game(delta, 'DeltaToSessionBest', 'DeltaToAllTimeBest', 'BestSplitDelta', 'SelfsplitDelta'),
  ...game(sectors, 'CurrentSectorIndex', 'SectorsCount'),
  [`${gameData}Position`, slider(1, 60)],
  ...game(cars, 'PlayerLeaderboardPosition', 'OpponentsCount', 'PlayerClassOpponentsCount'),
  ...game(cars, 'BestLapOpponentPosition', 'BestLapOpponentSameClassPosition'),
  ...game(cars, 'BestLapOpponent.Position', 'BestLapOpponent.PositionInClass'),
  ...game(onOff, 'Flag_Black', 'Flag_Blue', 'Flag_Checkered', 'Flag_Green', 'Flag_White'),
  ...game(onOff, 'Flag_Yellow', 'IsInPit', 'IsInPitLane', 'SpotterCarLeft', 'SpotterCarRight'),
  ...game(pitSeconds, 'IsInPitSince', 'LastPitStopDuration'),
  ...game(field, 'SessionOdo', 'SessionOdoLocalUnit', 'StintOdo', 'StintOdoLocalUnit'),
  ...game(trackMetres, 'TrackLength', 'TrackPositionMeters'),
  ...game(slider(0, 1, 0.001), 'TrackPositionPercent'),
  ...game(field, 'CarCoordinates01', 'CarCoordinates02', 'CarCoordinates03'),
  ...game(slider(-90, 90), 'OrientationPitch'),
  ...game(slider(-180, 180), 'OrientationRoll', 'OrientationYaw'),
  ...game(field, 'OrientationPitchAcceleration', 'OrientationRollAcceleration'),
  ...game(field, 'OrientationYawAcceleration', 'OrientationYawVelocity'),
  ...game(linearAcceleration, 'AccelerationHeave', 'AccelerationSurge', 'AccelerationSway'),
  ...game(slider(0, 6, 0.1), 'GlobalAccelerationG'),
  ...game(percent, 'CarDamage1', 'CarDamage2', 'CarDamage3', 'CarDamage4', 'CarDamage5'),
  ...game(percent, 'CarDamagesAvg', 'CarDamagesMin', 'CarDamagesMax'),
  ...under(`${gameData}TyrePressure`, wheels, tyrePressure),
  ...under(
    `${gameData}TyreTemperature`,
    wheels.flatMap((wheel) => ['', 'Inner', 'Middle', 'Outer'].map((zone) => `${wheel}${zone}`)),
    tyreTemperature,
  ),
  ...game(tyreTemperature, 'TyresTemperatureAvg', 'TyresTemperatureMin', 'TyresTemperatureMax'),
  ...under(`${gameData}TyreCoreTemperature`, ['1', '2', '3', '4', 'Min', 'Max'], tyreTemperature),
  ...under(`${gameData}TyreWear`, wheels, percent),
  ...game(percent, 'TyresWearAvg', 'TyresWearMin', 'TyresWearMax'),
  ...under(`${gameData}LastLapTyreWear`, wheels, percent),
  // Games count tyre dirt on scales of their own.
  ...under(`${gameData}TyreDirt`, wheels, field),
  ...game(field, 'TyresDirtyLevelAvg', 'TyresDirtyLevelMin', 'TyresDirtyLevelMax'),
  ...under(`${gameData}BrakeTemperature`, wheels, brakeTemperature),
  ...game(brakeTemperature, 'BrakesTemperatureAvg', 'BrakesTemperatureMin'),
  ...game(brakeTemperature, 'BrakesTemperatureMax'),
  ...under(
    `${computed}Fuel_`,
    ['CurrentLapConsumption', 'LastLapConsumption', 'LitersPerLap'],
    fuelPerLap,
  ),
  [`${computed}Fuel_Percent`, percent],
  [`${computed}Fuel_RemainingLaps`, slider(0, 100, 0.1)],
  ['DataCorePlugin.GameRunning', onOff],
  ['DataCorePlugin.GamePaused', onOff],
  ...under(
    tracker,
    [
      'SessionBestLiveDeltaSeconds',
      'AllTimeBestLiveDeltaSeconds',
      'SessionBestLiveDeltaProgressSeconds',
      'AllTimeBestLiveDeltaProgressSeconds',
      'SessionBestLastLapDelta',
      'AllTimeBestLastLapDelta',
    ],
    delta,
  ),
  ...Array.from({ length: 10 }, (_, index) => {
    const lap = `${tracker}PreviousLap_${String(index).padStart(2, '0')}_`;
    return [
      ...under(lap, ['IsCurrentSession'], onOff),
      ...under(lap, ['DeltaToSessionBest', 'DeltaToAllTimeBest', 'DeltaToBest'], delta),
    ];
  }).flat(),
]);

/** What an input starts at when that is not zero or empty. */
export const INPUT_STARTS: ReadonlyMap<string, number | string> = new Map<string, number | string>([
  // The neutral label, as the input's description says.
  [`${gameData}Gear`, 'N'],
  [`${gameData}Position`, 1],
]);
