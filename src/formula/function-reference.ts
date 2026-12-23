import type { LeaderboardCar } from './leaderboard-field';
import { double, int32, type FormulaValue } from './values';

export type ReferenceGroup =
  | 'Maths'
  | 'Text and time'
  | 'Colours'
  | 'Leaderboard'
  | 'Over time'
  | 'Dashboard'
  | 'Hardware and system'
  | 'Operators and conditions'
  | 'Writing values'
  | 'Format codes';

export type ReferenceValueKind =
  'number' | 'whole number' | 'text' | 'true or false' | 'colour' | 'duration' | 'any value';

export interface ReferenceArgument {
  readonly name: string;
  readonly meaning: string;
  readonly kind: ReferenceValueKind;
  readonly optional: boolean;
  /** Set on a last argument that can be given any number of times. */
  readonly repeats?: true;
}

export interface ReferenceSituation {
  /** What the reader is told; the fields below are the same situation for the evaluator. */
  readonly description: string;
  /** Input values by the name written in the formula, at the moment the result is read. */
  readonly inputs?: Readonly<Record<string, FormulaValue>>;
  /** What the formula saw before that moment, oldest first. */
  readonly earlier?: readonly {
    readonly msAgo: number;
    readonly inputs: Readonly<Record<string, FormulaValue>>;
  }[];
  /** Changes to the rows of the default field of cars, first row first. */
  readonly cars?: readonly Partial<LeaderboardCar>[];
}

export interface ReferenceExample {
  readonly formula: string;
  /** The result as a text item shows it; empty when there is nothing to show. */
  readonly result: string;
  /** Left out when the result depends on the formula alone. */
  readonly situation?: ReferenceSituation;
}

export type ReferenceEntry = {
  readonly name: string;
  readonly group: ReferenceGroup;
  readonly summary: string;
  readonly arguments: readonly ReferenceArgument[];
  readonly examples: readonly ReferenceExample[];
  readonly traps: readonly string[];
  readonly searchWords: readonly string[];
} & (
  | { /** Written as `name(arguments)`. */ readonly form: 'call' }
  /** Operators, `? :`, ways of writing values and format codes. */
  | { readonly form: 'written'; readonly written: string }
);

const ticks = (milliseconds: number) => BigInt(milliseconds) * 10_000n;

const lastLaps: ReferenceSituation = {
  description:
    'You are 4th. Last laps: the leader 1:31.482, the car just ahead of you 1:31.905, you 1:32.120.',
  cars: [
    { lastLapTime: ticks(91_482) },
    { lastLapTime: ticks(91_760) },
    { lastLapTime: ticks(91_905) },
    { lastLapTime: ticks(92_120) },
  ],
};

export const referenceEntries: readonly ReferenceEntry[] = [
  {
    form: 'call',
    name: 'maptwocolors',
    group: 'Colours',
    summary:
      'Gives a colour between two colours, depending on where a number lies between two limits. Use it to fade a colour as a temperature, fuel level or engine speed changes.',
    arguments: [
      { name: 'value', meaning: 'The number to follow.', kind: 'number', optional: false },
      {
        name: 'start',
        meaning: 'At this number you get the first colour.',
        kind: 'number',
        optional: false,
      },
      {
        name: 'end',
        meaning:
          'At this number you get the second colour. It can be smaller than start, to run the other way.',
        kind: 'number',
        optional: false,
      },
      {
        name: 'startColour',
        meaning:
          "A colour name such as 'Red', or a code such as '#FF0000'. With eight digits, the first two set how solid the colour is ('#80FF0000' is half see-through red).",
        kind: 'colour',
        optional: false,
      },
      {
        name: 'endColour',
        meaning: 'The second colour, written the same way.',
        kind: 'colour',
        optional: false,
      },
    ],
    examples: [
      {
        formula: "maptwocolors([TyreTemperatureFrontLeft], 60, 100, 'Blue', 'Red')",
        result: '#FF800080',
        situation: {
          description: 'The front left tyre is at 80 °C, half way between the limits.',
          inputs: { TyreTemperatureFrontLeft: double(80) },
        },
      },
      {
        formula: "maptwocolors([TyreTemperatureFrontLeft], 60, 100, 'Blue', 'Red')",
        result: '#FFFF0000',
        situation: {
          description: 'The tyre is at 115 °C. Past a limit, the colour stays at that limit.',
          inputs: { TyreTemperatureFrontLeft: double(115) },
        },
      },
      {
        formula: "maptwocolors([Rpms], 6000, 8000, '#00FF0000', '#FFFF0000')",
        result: '#80FF0000',
        situation: {
          description: 'The engine is at 7000 rpm: a red warning that is half faded in.',
          inputs: { Rpms: double(7000) },
        },
      },
    ],
    traps: [
      'The result is a code of the form #AARRGGBB (how solid, red, green, blue). Use it on a colour property; a text item shows the code itself.',
      'It takes exactly five values. With any other number SimHub gives an empty result without an error.',
      'A misspelt colour gives no result, even while the other colour is the one in use.',
      'For three colours, such as cold, good and hot, use mapthreecolors.',
    ],
    searchWords: ['colour', 'color', 'fade', 'gradient', 'blend', 'temperature', 'heat'],
  },
  {
    form: 'call',
    name: 'format',
    group: 'Text and time',
    summary:
      'Turns a number, time or date into text written the way you choose: how many decimals, a plus sign, or minutes and seconds for a lap time.',
    arguments: [
      {
        name: 'value',
        meaning: 'What to write out.',
        kind: 'any value',
        optional: false,
      },
      {
        name: 'pattern',
        meaning:
          "How to write it. Numbers: '0' is a digit that is always shown, '#' a digit shown only if needed ('0.0' gives one decimal). Times: h, m, s and f are hours, minutes, seconds and parts of a second, with \\\\ before each ':' or '.'.",
        kind: 'text',
        optional: false,
      },
      {
        name: 'addSign',
        meaning:
          'true puts + in front of a number that is zero or more. Left out, only negative numbers have a sign. It does nothing to times and dates.',
        kind: 'true or false',
        optional: true,
      },
    ],
    examples: [
      {
        formula: String.raw`format([LastLapTime], 'm\\:ss\\.fff')`,
        result: '1:32.120',
        situation: {
          description: 'Your last lap took 1 minute 32.12 seconds.',
          inputs: { LastLapTime: { kind: 'timespan', ticks: ticks(92_120) } },
        },
      },
      {
        formula: "format([DeltaToSessionBest], '0.00', true)",
        result: '+0.35',
        situation: {
          description: 'You are 0.35 seconds slower than the best lap of the session.',
          inputs: { DeltaToSessionBest: double(0.35) },
        },
      },
      {
        formula: "format([Fuel], '0.0') + ' L'",
        result: '12.3 L',
        situation: {
          description: 'There are 12.34 litres in the tank.',
          inputs: { Fuel: double(12.34) },
        },
      },
      {
        formula: "format([SpeedKmh], '000')",
        result: '087',
        situation: {
          description: 'You are driving at 87 km/h.',
          inputs: { SpeedKmh: double(87) },
        },
      },
    ],
    traps: [
      "In a time pattern, ':' and '.' need two backslashes in front, as in the lap time example. Without them there is no result.",
      'A time pattern leaves out the minus sign of a negative time.',
      "'%' in a number pattern multiplies the number by 100. For a value that is already a percentage, add the sign afterwards: format([FuelPercent], '0') + '%'.",
      'A value that is already text is returned unchanged, whatever the pattern says.',
      'If there is no value, the result is empty.',
      'It takes two or three values. With any other number SimHub gives an empty result without an error.',
    ],
    searchWords: ['decimals', 'round', 'lap time', 'minutes', 'seconds', 'plus sign', 'digits'],
  },
  {
    form: 'call',
    name: 'changed',
    group: 'Over time',
    summary:
      'Is true for a short while after a value changes. Use it to show something for a few seconds when you change gear, traction control or another setting.',
    arguments: [
      {
        name: 'duration',
        meaning: 'How long it stays true after a change, in milliseconds (2000 is 2 seconds).',
        kind: 'number',
        optional: false,
      },
      { name: 'value', meaning: 'The value to watch.', kind: 'any value', optional: false },
      {
        name: 'reset',
        meaning:
          'While this is true the result is false, and the current value is taken as the new starting point.',
        kind: 'true or false',
        optional: true,
      },
    ],
    examples: [
      {
        formula: 'changed(2000, [Gear])',
        result: 'True',
        situation: {
          description: 'You shifted from 3rd to 4th gear 1 second ago.',
          earlier: [
            { msAgo: 1500, inputs: { Gear: '3' } },
            { msAgo: 1000, inputs: { Gear: '4' } },
          ],
          inputs: { Gear: '4' },
        },
      },
      {
        formula: 'changed(2000, [Gear])',
        result: 'False',
        situation: {
          description: 'You shifted 3 seconds ago, so the 2 seconds are over.',
          earlier: [
            { msAgo: 3500, inputs: { Gear: '3' } },
            { msAgo: 3000, inputs: { Gear: '4' } },
          ],
          inputs: { Gear: '4' },
        },
      },
      {
        formula: "if(changed(3000, [TCLevel]), 'TC ' + [TCLevel], '')",
        result: 'TC 4',
        situation: {
          description: 'You turned traction control from 3 to 4 a second ago.',
          earlier: [
            { msAgo: 2000, inputs: { TCLevel: int32(3) } },
            { msAgo: 1000, inputs: { TCLevel: int32(4) } },
          ],
          inputs: { TCLevel: int32(4) },
        },
      },
      {
        formula: 'changed(3000, [TCLevel], [IsInPit] = 1)',
        result: 'False',
        situation: {
          description:
            'Traction control was changed a second ago, but the car is in its pit box, so it is ignored.',
          earlier: [{ msAgo: 2000, inputs: { TCLevel: int32(3), IsInPit: int32(0) } }],
          inputs: { TCLevel: int32(4), IsInPit: int32(1) },
        },
      },
    ],
    traps: [
      'The duration comes first, then the value.',
      'The first time the formula runs it has nothing to compare with, so it gives false.',
      'Every change starts the time again, including a change back. A value that moves all the time, such as speed, keeps it true.',
      'It only looks at the value when that part of the formula runs. In the unused branch of if, or after a false condition and &&, it is not watching.',
      'Each binding remembers its own values.',
      'It takes two or three values. With any other number SimHub gives an empty result without an error.',
    ],
    searchWords: ['change', 'popup', 'show briefly', 'notify', 'timer', 'flash', 'setting'],
  },
  {
    form: 'call',
    name: 'left',
    group: 'Text and time',
    summary:
      'Gives part of a text, counted from its beginning: skip some characters, then keep a number of them. Use it to shorten names.',
    arguments: [
      {
        name: 'value',
        meaning: 'The text to cut. A number is turned into text first.',
        kind: 'any value',
        optional: false,
      },
      {
        name: 'start',
        meaning: 'How many characters to skip. 0 starts at the first one.',
        kind: 'whole number',
        optional: false,
      },
      {
        name: 'length',
        meaning: 'The largest number of characters to keep.',
        kind: 'whole number',
        optional: false,
      },
    ],
    examples: [
      {
        formula: 'ucase(left(drivername(1), 0, 3))',
        result: 'MAY',
        situation: { description: 'The leader is Maya Reed.' },
      },
      {
        formula: 'left([CarModel], 4, 2)',
        result: 'M4',
        situation: {
          description: 'You drive a BMW M4 GT3.',
          inputs: { CarModel: 'BMW M4 GT3' },
        },
      },
      {
        formula: 'left([TrackName], 0, 10)',
        result: 'Monza',
        situation: {
          description: 'The track name is shorter than 10 characters, so all of it is kept.',
          inputs: { TrackName: 'Monza' },
        },
      },
    ],
    traps: [
      'It always takes three values: the text, the start and the length. left([TrackName], 3) gives an empty result in SimHub, without an error.',
      'The start counts from 0: left([TrackName], 1, 3) begins at the second character.',
      'Spaces count as characters.',
      'If the start is at or past the end of the text, the result is empty. A negative start or length counts as 0.',
    ],
    searchWords: ['cut', 'shorten', 'substring', 'first letters', 'abbreviate', 'name', 'text'],
  },
  {
    form: 'call',
    name: 'driverlastlap',
    group: 'Leaderboard',
    summary: 'Gives the time of the last completed lap of one car on the leaderboard.',
    arguments: [
      {
        name: 'position',
        meaning:
          'Which row of the leaderboard: 1 is the leader, 2 the car behind it, and so on. getplayerleaderboardposition() is your own row.',
        kind: 'whole number',
        optional: false,
      },
    ],
    examples: [
      { formula: 'driverlastlap(1)', result: '00:01:31.4820000', situation: lastLaps },
      {
        formula: String.raw`format(driverlastlap(getplayerleaderboardposition()), 'm\\:ss\\.fff')`,
        result: '1:32.120',
        situation: lastLaps,
      },
      {
        formula: String.raw`format(driverlastlap(getopponentleaderboardposition_aheadbehind(-1)), 'm\\:ss\\.fff')`,
        result: '1:31.905',
        situation: lastLaps,
      },
      {
        formula:
          "format(timespantoseconds(driverlastlap(getplayerleaderboardposition())) - timespantoseconds(driverlastlap(1)), '0.000', true)",
        result: '+0.638',
        situation: lastLaps,
      },
    ],
    traps: [
      'On its own the time is shown with hours and seven decimals. Put format around it, as in the second example.',
      'To subtract one lap time from another, turn both into seconds with timespantoseconds first.',
      'The position is a row of the leaderboard, not a car number.',
      'If there is no car in that row, the result is empty. Before a car has set a lap time, the result is empty or zero, depending on the game.',
    ],
    searchWords: ['lap time', 'previous lap', 'opponent', 'rival', 'leader', 'timing'],
  },
];
