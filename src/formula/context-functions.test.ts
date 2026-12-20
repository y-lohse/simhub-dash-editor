import { describe, expect, it } from 'vitest';
import { evaluateFormula, type FormulaInputs } from './evaluate-formula';
import { hardwareCallKey } from './hardware-functions';
import { parseFormula } from './parse-formula';
import { double, int32, int64, single, type FormulaValue } from './values';

const properties = new Map<string, FormulaValue>([
  ['DataCorePlugin.GameData.Rpms', int32(4200)],
  ['variable.laptarget', int32(10)],
  ['DataCorePlugin.GameData.Bad', { kind: 'int32', value: 2147483648 }],
]);
const inputs: FormulaInputs = { lookup: (name) => properties.get(name) };

function evaluate(source: string, context: FormulaInputs = inputs) {
  const parsed = parseFormula(source);
  if ('error' in parsed) throw new Error(parsed.error.message);
  return evaluateFormula(parsed.tree, context);
}

const dashboard = {
  activeScreenName: 'Widget timing',
  rootDashboardScreenName: 'Race',
  width: 1024,
  height: 768,
  directory: 'DashTemplates/Endurance',
  repeatIndices: [3, 5],
  minimumShownRpm: 2000,
  maxRpm: 10000,
};

describe('dashboard info functions', () => {
  it.each([
    ['activescreenname()', 'Widget timing'],
    ['rootdashboardscreenname()', 'Race'],
    ['dashboardwidth()', double(1024)],
    ['dashboardheight()', double(768)],
    ['dashboarddirectory()', 'DashTemplates/Endurance'],
    ['getrpmtickvalue(0)', double(2000)],
    ['getrpmtickvalue(25)', double(4000)],
    ['getrpmtickvalue(100)', double(10000)],
    ['getrpmtickvalue(125)', double(12000)],
    ['repeatindex()', int32(5)],
    ['repeatindex(0)', int32(5)],
    ['repeatindex(1)', int32(3)],
  ])('evaluates %s from dashboard context', (source, value) => {
    expect(evaluate(source, { ...inputs, dashboard })).toEqual({ value });
  });

  it('accepts the first copy and a known null root screen', () => {
    expect(evaluate('repeatindex()', { ...inputs, dashboard: { repeatIndices: [1] } })).toEqual({
      value: int32(1),
    });
    expect(
      evaluate('rootdashboardscreenname()', {
        ...inputs,
        dashboard: { rootDashboardScreenName: null },
      }),
    ).toEqual({ value: null });
  });

  it.each([
    ['activescreenname()', 'activescreenname requires dashboard.activeScreenName'],
    [
      'rootdashboardscreenname()',
      'rootdashboardscreenname requires dashboard.rootDashboardScreenName',
    ],
    ['dashboardwidth()', 'dashboardwidth requires dashboard.width'],
    ['dashboardheight()', 'dashboardheight requires dashboard.height'],
    ['dashboarddirectory()', 'dashboarddirectory requires dashboard.directory'],
    ['repeatindex()', 'repeatindex requires dashboard.repeatIndices'],
    ['getrpmtickvalue(50)', 'getrpmtickvalue requires dashboard.minimumShownRpm'],
    ["getvalue('x', 0)", 'getvalue requires dashboard.storedValues'],
    ["setvalue('x', 0)", 'setvalue requires dashboard.storedValues'],
  ])('reports missing context for %s', (source, reason) => {
    expect(evaluate(source)).toEqual({ error: { position: 0, reason } });
    expect(evaluate(source, { ...inputs, dashboard: {} })).toEqual({
      error: { position: 0, reason },
    });
  });

  it('reports absent RPM endpoints, invalid percentages, or unavailable repetition depths', () => {
    expect(
      evaluate('getrpmtickvalue(25)', { ...inputs, dashboard: { minimumShownRpm: 0 } }),
    ).toEqual({
      error: { position: 0, reason: 'getrpmtickvalue requires dashboard.maxRpm' },
    });
    expect(evaluate("getrpmtickvalue('bad')", { ...inputs, dashboard })).toEqual({
      error: { position: 0, reason: 'getrpmtickvalue percentage must convert to a finite Double' },
    });
    expect(evaluate('repeatindex(2)', { ...inputs, dashboard })).toEqual({
      error: { position: 0, reason: 'repeatindex: no repeated layer at depth 2' },
    });
    expect(evaluate('repeatindex(-1)', { ...inputs, dashboard })).toEqual({
      error: { position: 0, reason: 'repeatindex depth must convert to a non-negative Int32' },
    });
  });
});

describe('indirect functions', () => {
  it.each([
    ["prop('Rp' + 'ms')", int32(4200)],
    ["prop('DataCorePlugin.GameData.Rpms')", int32(4200)],
    ["prop('Variable.LapTarget')", int32(10)],
    ["prop('rpms')", null],
    ["prop('Unknown')", null],
  ])('evaluates %s using the bracketed input lookup', (source, value) => {
    expect(evaluate(source)).toEqual({ value });
  });

  it('reports an invalid indirect input just like a bracketed input', () => {
    expect(evaluate("prop('Bad')")).toEqual(evaluate('[Bad]'));
    expect(evaluate('[Bad]')).toEqual({
      error: { position: 0, reason: 'Input Bad is outside the range of int32' },
    });
  });

  it('stores values across evaluations only in the caller’s map', () => {
    const storedValues = new Map<string, FormulaValue>();
    const context = { ...inputs, dashboard: { storedValues } };
    expect(evaluate("getvalue('Best', 99)", context)).toEqual({ value: int32(99) });
    expect(evaluate("setvalue('Be' + 'st', 42)", context)).toEqual({ value: int32(42) });
    expect(evaluate("getvalue('Best', unknown(), unknown())", context)).toEqual({
      value: int32(42),
    });
    expect(evaluate("getvalue('best', 100, unknown())", context)).toEqual({ value: int32(100) });
    expect(
      evaluate("getvalue('Best', 99)", { ...inputs, dashboard: { storedValues: new Map() } }),
    ).toEqual({ value: int32(99) });
    expect(evaluate("setvalue('Best', [Missing])", context)).toEqual({ value: null });
    expect(evaluate("getvalue('Best', 99)", context)).toEqual({ value: null });
    expect(evaluate('[Best]', context)).toEqual({ value: null });
  });
});

describe('hardware and system functions', () => {
  it.each([
    ['downloadstring', "'url', 5", ['url', int32(5)], 'response'],
    ['downloadstringasync', "'url', 5", ['url', int32(5)], 'cached response'],
    ['getcontrolleraxis', "'Wheel', 1", ['Wheel', int32(1)], double(0.25)],
    ['getcontrollerbuttonstate', "'Wheel', 2", ['Wheel', int32(2)], false],
    ['getcontrollername', '1', [int32(1)], 'Wheel'],
    ['getcontrollerpid', '1', [int32(1)], int32(456)],
    ['getdeviceaccessorycolor', '2', [int32(2)], '#FFFF0000'],
    ['getdevicebuttoncolor', '2', [int32(2)], '#FF00FF00'],
    ['getdevicehardwareledcolor', '2', [int32(2)], '#FF0000FF'],
    ['getdeviceinstanceid', '', [], 'wheel-1'],
    ['getdevicetelemetryledcolor', '2', [int32(2)], '#FFFFFFFF'],
    ['getdevicetypeid', '', [], 'type-1'],
    ['getdevicetypename', '', [], 'Wheel'],
    ['gethidmessage', "'Wheel', 0", ['Wheel', int32(0)], 'FF00'],
    ['gethidmessagebyte', "'Wheel', 0, 1", ['Wheel', int32(0), int32(1)], int32(0)],
    ['isbuttonpressed', '', [], true],
    ['readtextfile', "'settings.txt'", ['settings.txt'], null],
    ['timesincelastevent', "'Shift'", ['Shift'], int32(80)],
  ] satisfies [string, string, FormulaValue[], FormulaValue][])(
    'uses only test values for %s',
    (name, args, values, value) => {
      const key = hardwareCallKey(name, values);
      expect(
        evaluate(`${name}(${args})`, { ...inputs, testValues: new Map([[key, value]]) }),
      ).toEqual({ value });
      expect(evaluate(`${name}(${args})`, { ...inputs, testValues: new Map() })).toEqual({
        error: { position: 0, reason: `no test value for ${key}` },
      });
    },
  );

  it('keys on argument values, not syntax, and reports a call when the map is absent', () => {
    const testValues = new Map([
      [hardwareCallKey('GETCONTROLLERAXIS', ['Wheel', int32(3)]), double(0.25)],
      [hardwareCallKey('getcontrolleraxis', ['Wheel', int32(4)]), double(0.75)],
    ]);
    expect(evaluate("GetControllerAxis('Wh' + 'eel', 1 + 2)", { ...inputs, testValues })).toEqual({
      value: double(0.25),
    });
    expect(evaluate("getcontrolleraxis('Wheel', 4)", { ...inputs, testValues })).toEqual({
      value: double(0.75),
    });
    expect(evaluate("getcontrolleraxis('Wheel', 3)")).toEqual({
      error: { position: 0, reason: 'no test value for getcontrolleraxis("Wheel", 3)' },
    });
  });

  it('exports keys that distinguish types, escaped strings, and argument boundaries', () => {
    expect(hardwareCallKey('TEST', [int32(3), '3', 'a, "b"', null, false])).toBe(
      'test(3, "3", "a, \\"b\\"", null, false)',
    );
    expect(
      hardwareCallKey('test', [
        int64(9007199254740993n),
        double(-0),
        single(3),
        { kind: 'decimal', coefficient: 30n, scale: 1 },
        { kind: 'date', ticks: 10n },
        { kind: 'timespan', ticks: 10n },
      ]),
    ).toBe('test(int64:9007199254740993, double:-0, single:3, decimal:30:1, date:10, timespan:10)');
  });

  it.each([
    ["writehid('Wheel', 'FF')", hardwareCallKey('writehid', ['Wheel', 'FF'])],
    ["triggeraction('Shift')", hardwareCallKey('triggeraction', ['Shift'])],
  ])('treats %s as a no-op even with a test value', (source, key) => {
    expect(evaluate(source)).toEqual({ value: null });
    expect(evaluate(source, { ...inputs, testValues: new Map([[key, true]]) })).toEqual({
      value: null,
    });
  });

  it('still evaluates action arguments', () => {
    expect(evaluate('triggeraction(unknown())')).toEqual({
      error: { position: 14, reason: 'Unknown function: unknown' },
    });
  });
});
