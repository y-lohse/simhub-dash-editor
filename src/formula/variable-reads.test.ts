import { describe, expect, it } from 'vitest';
import { renameVariableReads } from './variable-reads';

const renamed = (source: string) => renameVariableReads(source, 'Lap', 'Tour')?.source;
const mayBuild = (source: string) => renameVariableReads(source, 'Lap', 'Tour')?.mayBuildName;

describe('renaming a variable a formula reads', () => {
  it.each([
    ['[variable.Lap]', '[variable.Tour]'],
    ['[Variable.LAP] + 1', '[Variable.Tour] + 1'],
    [
      "if(isnull([variable.lap]), format(max([variable.Lap], 2), '0'), [variable.Lap])",
      "if(isnull([variable.Tour]), format(max([variable.Tour], 2), '0'), [variable.Tour])",
    ],
    ['-[variable.Lap]*(not [variable.Lap])', '-[variable.Tour]*(not [variable.Tour])'],
    [
      "if( [variable.Lap] > 0 ,\r\n\t'[variable.Lap]' ,\r\n\t[variable.Lap]\r\n)\r\n",
      "if( [variable.Tour] > 0 ,\r\n\t'[variable.Lap]' ,\r\n\t[variable.Tour]\r\n)\r\n",
    ],
    ["prop('variable.Lap')", "prop('variable.Tour')"],
    ["PROP( 'Variable.LAP' )", "PROP( 'Variable.Tour' )"],
    ["prop('\\u0076ariable.Lap')", "prop('variable.Tour')"],
    [
      "prop([variable.Lap] > 1 ? 'variable.Lap' : 'variable.Lapse')",
      "prop([variable.Tour] > 1 ? 'variable.Tour' : 'variable.Lapse')",
    ],
  ])('rewrites %j and nothing else', (source, expected) => {
    expect(renamed(source)).toBe(expected);
  });

  it.each([
    "'[variable.Lap]'",
    "'it''s' + 1",
    '[variable.Lapse] + [variable.Lap ] + [Lap] + [variables.Lap]',
    "prop('DataCorePlugin.' + 'variable.Lap')",
    "getvalue('variable.Lap', 0)",
  ])('leaves %j', (source) => {
    expect(renamed(source) ?? source).toBe(source);
  });

  it('writes a name that needs escaping in a text', () => {
    expect(renameVariableReads("prop('variable.a') + [variable.a]", 'a', "it's \\")?.source).toBe(
      "prop('variable.it\\'s \\\\') + [variable.it's \\]",
    );
  });

  it('gives nothing for a formula with a syntax error', () => {
    expect(renameVariableReads('[variable.Lap] +', 'Lap', 'Tour')).toBeNull();
  });

  it.each([
    "prop('variable.' + [Name])",
    "prop('variable.' + 'Lap')",
    "prop('var' + [Rest])",
    'prop([Name])',
    "prop(format([N], '0'))",
    "prop([Pit] ? 'Rpms' : 'variable.' + [Name])",
  ])('tells that %j may build the name', (source) => {
    expect(mayBuild(source)).toBe(true);
  });

  it.each([
    "prop('DataCorePlugin.' + [Name])",
    "prop('variable.Fuel' + [N])",
    "prop('variable.Lap')",
    'prop()',
    "'variable.' + [Name]",
  ])('tells that %j cannot', (source) => {
    expect(mayBuild(source)).toBe(false);
  });
});
