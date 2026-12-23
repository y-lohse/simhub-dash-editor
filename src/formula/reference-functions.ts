import {
  call,
  optional,
  required,
  type ReferenceArgument,
  type ReferenceEntry,
  type ReferenceGroup,
} from './reference-types';

const inGroup =
  (group: ReferenceGroup) =>
  (name: string, args: readonly ReferenceArgument[], summary: string, words: string) =>
    call(group, name, args, summary, words);

const maths = inGroup('Maths');
const text = inGroup('Text and time');
const colour = inGroup('Colours');
const overTime = inGroup('Over time');
const dashboard = inGroup('Dashboard');
const hardware = inGroup('Hardware and system');
const condition = inGroup('Operators and conditions');

const number = (name: string, meaning = 'number') => required(name, 'number', meaning);
const x = number('value');
const angle = number('angle', 'angle in radians');
const ratio = number('value', 'number from -1 to 1');
const pair = [number('a', 'first number'), number('b', 'second number')];

const sameKind =
  'The result is the same kind of number as `a`: if `a` is a whole number, `b` is rounded first.';

const colourText = 'colour name, `#RRGGBB` or `#AARRGGBB`';
const rampValue = required('value', 'number', 'number');
const twoColours = [
  rampValue,
  number('start', 'number that gives `startColour`'),
  number('end', 'number that gives `endColour`'),
  required('startColour', 'colour', colourText),
  required('endColour', 'colour', colourText),
];
const threeColours = [
  rampValue,
  number('start', 'number that gives `startColour`'),
  number('middle', 'number that gives `middleColour`, between `start` and `end`'),
  number('end', 'number that gives `endColour`'),
  required('startColour', 'colour', colourText),
  required('middleColour', 'colour', colourText),
  required('endColour', 'colour', colourText),
];

const watched = (verb: string): ReferenceArgument[] => [
  number('duration', 'milliseconds'),
  required('value', verb === 'watch' ? 'any value' : 'number', 'value to watch'),
  optional(
    'reset',
    'true or false',
    'while true, returns false and clears any earlier change. Default: false',
  ),
];

const textValue = required('value', 'text', 'text');
const substringLength = required('length', 'whole number', 'maximum number of characters');
const duration = required('value', 'duration', 'duration');

const deviceLed = (name: string, lights: string, words: string) =>
  hardware(
    name,
    [required('led', 'whole number', 'number of the light')],
    `Returns the colour of one of the device's ${lights}.`,
    `device led light colour color ${words}`,
  );

const controller = required('controller', 'text', 'name of the controller');
const hidDevice = required('device', 'text', 'name of the USB (HID) device');

export const functionReferenceEntries: readonly ReferenceEntry[] = [
  // Maths
  maths('abs', [x], 'Returns the number without its minus sign.', 'absolute positive magnitude'),
  maths(
    'acos',
    [ratio],
    'Returns the angle whose cosine is `value`, in radians.',
    'arccosine trigonometry angle inverse',
  ),
  maths(
    'asin',
    [ratio],
    'Returns the angle whose sine is `value`, in radians.',
    'arcsine trigonometry angle inverse',
  ),
  maths(
    'atan',
    [x],
    'Returns the angle whose tangent is `value`, in radians.',
    'arctangent trigonometry angle inverse slope',
  ),
  maths('ceiling', [x], 'Rounds a number up to a whole number.', 'round up integer'),
  maths('cos', [angle], 'Returns the cosine of an angle.', 'cosine trigonometry angle'),
  maths(
    'exp',
    [number('value', 'power')],
    'Returns e (about 2.718) raised to a power.',
    'exponential power',
  ),
  maths('floor', [x], 'Rounds a number down to a whole number.', 'round down integer'),
  maths(
    'ieeeremainder',
    pair,
    'Returns `a` minus `b` times the whole number nearest to `a / b`. The result can be negative.',
    'remainder modulo division rest',
  ),
  maths(
    'log',
    [number('value'), number('base', 'base of the logarithm')],
    'Returns the logarithm of a number in the given base.',
    'logarithm',
  ),
  maths('log10', [x], 'Returns the base 10 logarithm of a number.', 'logarithm decibel'),
  maths(
    'max',
    pair,
    `Returns the larger of two numbers. ${sameKind}`,
    'maximum largest biggest highest greater clamp limit',
  ),
  maths(
    'min',
    pair,
    `Returns the smaller of two numbers. ${sameKind}`,
    'minimum smallest lowest least clamp limit',
  ),
  maths(
    'maximum',
    pair,
    'Returns the larger of two numbers.',
    'max largest biggest highest greater',
  ),
  maths('minimum', pair, 'Returns the smaller of two numbers.', 'min smallest lowest least'),
  maths(
    'pow',
    [number('value'), number('power')],
    'Returns a number raised to a power.',
    'power exponent square cube',
  ),
  maths(
    'round',
    [number('value'), required('decimals', 'whole number', 'number of decimals, 0 to 15')],
    'Rounds a number to a number of decimals. A value exactly halfway goes to the even digit.',
    'rounding decimals precision nearest',
  ),
  maths(
    'sign',
    [x],
    'Returns -1 for a negative number, 0 for zero and 1 for a positive number.',
    'positive negative direction',
  ),
  maths('sin', [angle], 'Returns the sine of an angle.', 'sine trigonometry angle'),
  maths('sqrt', [x], 'Returns the square root of a number.', 'square root'),
  maths('tan', [angle], 'Returns the tangent of an angle.', 'tangent trigonometry angle'),
  maths(
    'truncate',
    [x],
    'Removes the decimals of a number, rounding towards zero.',
    'integer whole cut decimals round',
  ),

  // Text and time
  text(
    'compareversions',
    [
      required('left', 'text', 'version number with two to four parts separated by dots'),
      required('right', 'text', 'version number to compare with'),
    ],
    'Returns -1 if `left` is an older version than `right`, 0 if they are equal and 1 if it is newer.',
    'version release newer older',
  ),
  text(
    'format',
    [
      required('value', 'any value', 'number, duration or date'),
      required('pattern', 'text', 'format code'),
      optional(
        'addSign',
        'true or false',
        'if true, puts `+` before numbers of zero or more. Default: false',
      ),
    ],
    'Converts a number, duration or date to text using a format code. Text is returned unchanged.',
    'decimals digits round lap time minutes seconds date clock plus sign display',
  ),
  text(
    'isnull',
    [
      required('value', 'any value', 'value to test'),
      optional('replacement', 'any value', 'returned in place of an empty value'),
    ],
    'Without `replacement`, returns true if `value` is empty. With it, returns `value`, or `replacement` if `value` is empty.',
    'empty missing default fallback blank',
  ),
  text('lcase', [textValue], 'Converts text to lower case.', 'lowercase small letters'),
  text(
    'left',
    [
      textValue,
      required('start', 'whole number', 'position of the first character, counting from 0'),
      substringLength,
    ],
    'Returns up to `length` characters of a text, beginning at `start`.',
    'substring cut shorten first letters name',
  ),
  text(
    'padleft',
    [textValue, required('width', 'whole number', 'total number of characters')],
    'Adds spaces before a text until it has `width` characters. Longer text is returned unchanged.',
    'pad align right spaces width',
  ),
  text(
    'progress',
    [
      number('start', 'number that gives 0'),
      number('end', 'number that gives 100'),
      number('current', 'number to place between them'),
      optional(
        'steps',
        'whole number',
        'number of equal steps; the result is rounded down to a step',
      ),
    ],
    'Returns how far `current` is from `start` to `end`, as a percentage from 0 to 100.',
    'percentage percent ratio scale range bar',
  ),
  text(
    'replace',
    [
      textValue,
      required('search', 'text', 'text to find, upper and lower case counted as different'),
      required('replacement', 'text', 'text to put in its place'),
    ],
    'Replaces every occurrence of `search` in a text.',
    'substitute swap remove find',
  ),
  text(
    'right',
    [
      textValue,
      required('start', 'whole number', 'number of characters to skip at the end'),
      substringLength,
    ],
    'Returns up to `length` characters from the end of a text, after skipping `start` characters.',
    'substring cut shorten last letters end',
  ),
  text(
    'secondstotimespan',
    [number('seconds', 'number of seconds')],
    'Converts seconds to a duration, to the nearest millisecond.',
    'duration time convert lap',
  ),
  text(
    'tcase',
    [textValue],
    'Capitalises the first letter of each word. Words written fully in capitals stay unchanged.',
    'title case capitalize capital name',
  ),
  text(
    'timespantoseconds',
    [duration],
    'Converts a duration to a number of seconds.',
    'duration time convert lap',
  ),
  text(
    'toshorttime',
    [
      duration,
      required('decimals', 'whole number', 'number of decimals of the seconds, 0 to 7'),
      optional(
        'alwaysSign',
        'true or false',
        'if true, puts `+` before times of zero or more. Default: false',
      ),
      optional(
        'forceMinutes',
        'true or false',
        'if true, shows minutes even under one minute. Default: false',
      ),
    ],
    'Converts a duration to short text, leaving out leading hours and minutes that are zero.',
    'duration lap time format minutes seconds delta gap',
  ),
  text('ucase', [textValue], 'Converts text to upper case.', 'uppercase capitals capital letters'),

  // Colours
  colour(
    'createthreecolorsgradient',
    threeColours,
    'Returns the colour that matches where `value` lies on a gradient through three colours.',
    'colour color gradient blend fade ramp',
  ),
  colour(
    'createtwocolorsgradient',
    twoColours,
    'Returns the colour that matches where `value` lies on a gradient between two colours.',
    'colour color gradient blend fade ramp',
  ),
  colour(
    'mapthreecolors',
    threeColours,
    'Returns the colour that matches where `value` lies between `start`, `middle` and `end`. Outside that range, returns the nearest end’s colour.',
    'colour color gradient blend fade temperature tyre heat fuel rpm',
  ),
  colour(
    'maptwocolors',
    twoColours,
    'Returns the colour between two colours that matches where `value` lies between `start` and `end`. Outside that range, returns the nearest end’s colour.',
    'colour color gradient blend fade temperature tyre heat fuel rpm',
  ),

  // Over time
  overTime(
    'blink',
    [
      required('name', 'text', 'blinks with the same name keep in step'),
      number('delay', 'milliseconds between switches'),
      required('enabled', 'true or false', 'blinks while true'),
    ],
    'Returns true and false in turn while `enabled` is true, starting with true. Otherwise returns false.',
    'flash flashing flicker alarm warning',
  ),
  overTime(
    'changed',
    watched('watch'),
    'Returns true for `duration` after `value` changes, otherwise false. Each new change restarts the duration.',
    'change popup notify timer setting gear recent',
  ),
  overTime(
    'isdecreasing',
    watched('number'),
    'Returns true for `duration` after `value` goes down, otherwise false. A rise ends it at once.',
    'decrease falling lower drop down trend',
  ),
  overTime(
    'isincreasing',
    watched('number'),
    'Returns true for `duration` after `value` goes up, otherwise false. A fall ends it at once.',
    'increase rising higher up trend',
  ),
  overTime(
    'loopingtimer',
    [number('period', 'milliseconds before starting again')],
    'Returns the milliseconds elapsed, starting again from 0 after each `period`.',
    'timer cycle loop animation clock repeat',
  ),
  overTime(
    'rand',
    [required('max', 'whole number', 'upper limit, never returned itself')],
    'Returns a new random whole number from 0 to `max` minus 1.',
    'random number chance',
  ),
  overTime(
    'scroll',
    [
      textValue,
      required('width', 'whole number', 'number of characters shown'),
      number('delay', 'milliseconds per character'),
      optional('gap', 'text', 'text between the end and the next start. Default: one space'),
    ],
    'Returns a window of a text that moves one character at a time. Text no longer than `width` stays still.',
    'marquee ticker scrolling moving long name',
  ),

  // Dashboard
  dashboard(
    'activescreenname',
    [],
    'Returns the name of the screen being shown.',
    'page current screen',
  ),
  dashboard(
    'dashboarddirectory',
    [],
    'Returns the folder of the dashboard.',
    'path folder file location',
  ),
  dashboard(
    'dashboardheight',
    [],
    'Returns the height of the dashboard, in pixels.',
    'size resolution',
  ),
  dashboard(
    'dashboardwidth',
    [],
    'Returns the width of the dashboard, in pixels.',
    'size resolution',
  ),
  dashboard(
    'getrpmtickvalue',
    [number('percent', 'position along the gauge, 0 to 100')],
    'Returns the engine speed at a point of the rev gauge, between the lowest speed shown and the maximum.',
    'rpm revs tachometer tick label gauge',
  ),
  dashboard(
    'getvalue',
    [
      required('key', 'text', 'name of the stored value'),
      required('fallback', 'any value', 'returned if nothing is stored under `key`'),
      { ...optional('more', 'any value', 'further values are ignored'), repeats: true },
    ],
    'Returns a value stored with `setvalue`.',
    'read memory variable remember load',
  ),
  dashboard(
    'prop',
    [required('name', 'text', 'name of the input')],
    'Returns the value of the input with that name.',
    'property input telemetry data dynamic',
  ),
  dashboard(
    'repeatindex',
    [
      optional(
        'depth',
        'whole number',
        '0 for the closest repeated layer, 1 for the one around it. Default: 0',
      ),
    ],
    'Returns the number of the current copy of a repeated layer, counting from 1.',
    'repeat copy row index layer',
  ),
  dashboard(
    'rootdashboardscreenname',
    [],
    'Returns the name of the screen of the main dashboard, also from inside a widget.',
    'page screen widget parent',
  ),
  dashboard(
    'setvalue',
    [
      required('key', 'text', 'name to store the value under'),
      required('value', 'any value', 'value to store'),
    ],
    'Stores a value for the dashboard and returns it.',
    'write save memory variable remember',
  ),

  // Hardware and system
  hardware(
    'downloadstring',
    [
      required('url', 'text', 'web address'),
      number('refresh', 'milliseconds before downloading again'),
    ],
    'Returns the text found at a web address.',
    'web internet http download url fetch',
  ),
  hardware(
    'downloadstringasync',
    [
      required('url', 'text', 'web address'),
      number('refresh', 'milliseconds before downloading again'),
    ],
    'Returns the text found at a web address, downloading it in the background.',
    'web internet http download url fetch background',
  ),
  hardware(
    'getcontrolleraxis',
    [controller, required('axis', 'whole number', 'number of the axis')],
    'Returns the position of an axis of a game controller.',
    'joystick wheel pedal paddle analog input',
  ),
  hardware(
    'getcontrollerbuttonstate',
    [controller, required('button', 'whole number', 'number of the button')],
    'Returns whether a button of a game controller is pressed.',
    'joystick wheel button box press input',
  ),
  hardware(
    'getcontrollername',
    [required('index', 'whole number', 'number of the controller')],
    'Returns the name of a game controller.',
    'joystick wheel device',
  ),
  hardware(
    'getcontrollerpid',
    [required('index', 'whole number', 'number of the controller')],
    'Returns the USB product ID of a game controller.',
    'joystick wheel device usb identifier',
  ),
  deviceLed('getdeviceaccessorycolor', 'accessory lights', 'accessory'),
  deviceLed('getdevicebuttoncolor', 'button lights', 'button'),
  deviceLed('getdevicehardwareledcolor', 'lights as the hardware sets them', 'hardware'),
  hardware(
    'getdeviceinstanceid',
    [],
    'Returns the ID of this particular device.',
    'device identifier serial',
  ),
  deviceLed('getdevicetelemetryledcolor', 'telemetry lights', 'telemetry rpm'),
  hardware(
    'getdevicetypeid',
    [],
    'Returns the ID of the model of this device.',
    'device identifier model',
  ),
  hardware('getdevicetypename', [], 'Returns the model name of this device.', 'device model'),
  hardware(
    'gethidmessage',
    [hidDevice, required('report', 'whole number', 'number of the message type')],
    'Returns the latest message received from a USB device.',
    'hid usb report raw input',
  ),
  hardware(
    'gethidmessagebyte',
    [
      hidDevice,
      required('report', 'whole number', 'number of the message type'),
      required('index', 'whole number', 'position of the byte, counting from 0'),
    ],
    'Returns one byte of the latest message received from a USB device.',
    'hid usb report raw input',
  ),
  hardware(
    'isbuttonpressed',
    [],
    'Returns true while the button is pressed.',
    'button press input',
  ),
  hardware(
    'readtextfile',
    [required('path', 'text', 'location of the file')],
    'Returns the content of a text file.',
    'file read load disk',
  ),
  hardware(
    'timesincelastevent',
    [required('event', 'text', 'name of the event')],
    'Returns the time elapsed since an event last happened.',
    'elapsed timer action trigger',
  ),
  hardware(
    'triggeraction',
    [required('action', 'text', 'name of the action')],
    'Runs a SimHub action. Returns empty.',
    'action run command press event',
  ),
  hardware(
    'writehid',
    [hidDevice, required('data', 'text', 'bytes to send')],
    'Sends data to a USB device. Returns empty.',
    'hid usb send output',
  ),

  // Conditions
  condition(
    'if',
    [
      required('condition', 'true or false', 'condition to test'),
      required('whenTrue', 'any value', 'returned if the condition is true'),
      required('whenFalse', 'any value', 'returned if the condition is false'),
    ],
    'Returns one of two values, depending on a condition.',
    'condition else choose ternary test',
  ),
  condition(
    'in',
    [
      required('value', 'any value', 'value to look for'),
      required('match', 'any value', 'value to compare with'),
      { ...optional('more', 'any value', 'further values to compare with'), repeats: true },
    ],
    'Returns true if `value` equals any of the other values.',
    'list contains one of any equals member',
  ),
];
