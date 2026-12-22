import { describe, expect, it } from 'vitest';
import { evaluateFormula } from '../formula/evaluate-formula';
import { parseFormula } from '../formula/parse-formula';
import { testFormulaContext } from '../formula/test-fixtures/formula-context';
import { double, type FormulaValue } from '../formula/values';
import type { DashboardPackage } from '../model/dashboard';
import { findDashboardInputs, type HardwareCall } from '../model/input-finder';
import { hardwareFields, hardwareTestValues } from './hardware-values';

function call(name: string, args: string[], constantArguments = true): HardwareCall {
  return { name, arguments: args, constantArguments, uses: [] };
}

/** What `expression` computes when the only hardware value is `value` under `key`. */
function computeWith(expression: string, key: string, value: string) {
  const parsed = parseFormula(expression);
  if ('error' in parsed) throw new Error(parsed.error.message);
  const result = evaluateFormula(
    parsed,
    testFormulaContext({ hardwareValues: new Map([[key, value]]) }),
  );
  return 'error' in result ? result.error.reason : result.value;
}

describe('hardwareFields', () => {
  it.each([
    ["getcontrollerbuttonstate('Wheel', 3)", 'getcontrollerbuttonstate', ["'Wheel'", '3']],
    ["getcontrolleraxis('Pedals', 2.5)", 'getcontrolleraxis', ["'Pedals'", '2.5']],
    ['gethidmessagebyte(-1, true, 7)', 'gethidmessagebyte', ['-1', 'true', '7']],
    ['readtextfile(#2026-12-22#)', 'readtextfile', ['#2026-12-22#']],
    ['getdevicetypename()', 'getdevicetypename', []],
  ])('keys %s as the formula looks its test value up', (expression, name, args) => {
    const [field] = hardwareFields([call(name, args)]);
    expect(field?.label).toBe(`${name}(${args.join(', ')})`);
    if (field?.key == null) throw new Error('The call has no key');
    expect(computeWith(expression, field.key, 'set')).toBe('set');
  });

  it('keeps the argument types apart', () => {
    const keys = hardwareFields([
      call('getcontrollerbuttonstate', ["'Wheel'", '3']),
      call('getcontrollerbuttonstate', ["'Wheel'", '3.0']),
      call('getcontrollerbuttonstate', ["'Wheel'", "'3'"]),
    ]).map((field) => field.key);
    expect(new Set(keys).size).toBe(3);
  });

  it('gives calls written differently that ask for the same value one field', () => {
    expect(
      hardwareFields([
        call('getcontrollerbuttonstate', ["'Wheel'", '03']),
        call('getcontrollerbuttonstate', ["'Wheel'", '3']),
      ]),
    ).toEqual([
      {
        label: "getcontrollerbuttonstate('Wheel', 03)",
        key: 'getcontrollerbuttonstate("Wheel", 3)',
      },
    ]);
  });

  it('lists calls that cannot be given a test value, with the reason', () => {
    expect(
      hardwareFields([
        call('getcontrollerbuttonstate', ["'Wheel'", '[Gear]'], false),
        call('triggeraction', ["'Pit'"]),
        call('getcontrollername', ['99999999999999999999']),
      ]),
    ).toEqual([
      {
        label: "getcontrollerbuttonstate('Wheel', [Gear])",
        key: null,
        reason: 'Its arguments depend on other values.',
      },
      {
        label: "triggeraction('Pit')",
        key: null,
        reason: 'An action: the editor never performs it and the call gives null.',
      },
      {
        label: 'getcontrollername(99999999999999999999)',
        key: null,
        reason: 'Its argument 99999999999999999999 fails: Integer literal is outside Int64 range.',
      },
    ]);
  });

  it("reads the finder's calls", () => {
    const pkg: DashboardPackage = {
      folderName: 'Hardware',
      main: {
        fileName: 'Hardware.djson',
        dashboard: {
          Variables: {
            DashboardVariables: [
              {
                VariableName: 'Pressed',
                ValueExpression: { Expression: "getcontrollerbuttonstate( 'Wheel' ,  3 )" },
              },
            ],
          },
        },
        metadata: null,
        images: null,
      },
      widgets: [],
      fonts: [],
      otherFiles: [],
    };
    const [field] = hardwareFields(findDashboardInputs(pkg).hardware);
    expect(field).toEqual({
      label: "getcontrollerbuttonstate('Wheel', 3)",
      key: 'getcontrollerbuttonstate("Wheel", 3)',
    });
  });
});

describe('hardwareTestValues', () => {
  it('gives each set value under its key, numbers as Double', () => {
    expect(
      hardwareTestValues(
        new Map([
          ['a()', { type: 'number', value: 3 }],
          ['b()', { type: 'boolean', value: true }],
          ['c()', { type: 'date', now: true }],
        ]),
        42n,
      ),
    ).toEqual(
      new Map<string, FormulaValue>([
        ['a()', double(3)],
        ['b()', true],
        ['c()', { kind: 'date', ticks: 42n }],
      ]),
    );
  });
});
