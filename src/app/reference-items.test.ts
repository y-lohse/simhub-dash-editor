import { snippet } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { parseFormula } from '../formula/parse-formula';
import { nameAt } from './formula-tokens';
import {
  findReferenceItem,
  groupReferenceItems,
  insertionOf,
  referenceItems,
  type ReferenceItem,
} from './reference-items';

const items = referenceItems([
  { VariableName: 'Held', ValueExpression: { Expression: '[SpeedKmh]' } },
  { VariableName: 'held' },
  { VariableName: 'a]b' },
]);

function item(key: string): ReferenceItem {
  const found = items.find((one) => one.key === key);
  if (found === undefined) throw new Error(`No item ${key}`);
  return found;
}

describe('insertionOf', () => {
  it.each([
    ['entry:round', 'snippet', 'round(${1:value}, ${2:decimals})${0}'],
    // The optional third argument is left out.
    ['entry:format', 'snippet', 'format(${1:value}, ${2:pattern})${0}'],
    ['entry:a + b', 'snippet', '${1:a} + ${2:b}${0}'],
    ['entry:not a', 'snippet', 'not ${1:a}'],
    ['entry:-a', 'snippet', '-${1:a}'],
    ['entry:condition ? a : b', 'snippet', '${1:condition} ? ${2:a} : ${3:b}${0}'],
    ['entry:Text', 'snippet', "'${1:text}'"],
    ['input:DataCorePlugin.GameData.SpeedKmh', 'text', '[SpeedKmh]'],
    ['input:DataCorePlugin.GameRunning', 'text', '[DataCorePlugin.GameRunning]'],
    ['variable:held', 'text', '[variable.Held]'],
  ])('%s', (key, kind, text) => {
    expect(insertionOf(item(key))).toEqual({ kind, text });
  });

  it('writes a formula that reads, for everything it can insert', () => {
    const written = items.flatMap((one) => {
      const insertion = insertionOf(one);
      if (insertion === null) return [];
      if (insertion.kind === 'text') return [insertion.text];
      let state = EditorState.create();
      snippet(insertion.text)(
        {
          state,
          dispatch: (transaction) => {
            state = transaction.state;
          },
        },
        null,
        0,
        0,
      );
      return [state.doc.toString()];
    });
    expect(written.filter((text) => 'error' in parseFormula(text))).toEqual([]);
    expect(written).toContain('#12/31/2026 14:30:00#');
    expect(written).toContain("'sc#R,G,B'");
    expect(written).toContain('driversectorbestlap(position, sector, includePrevious)');
  });

  it('has nothing for a format code, numbers, or a name no bracket can hold', () => {
    expect(insertionOf(item('entry:0 (number, in a pattern)'))).toBeNull();
    expect(insertionOf(item('entry:Numbers'))).toBeNull();
    expect(insertionOf(item('variable:a]b'))).toBeNull();
  });
});

describe('the entry of a name in a formula', () => {
  const source = "If([SpeedKmh] > 1 and true, prop('variable.HELD'), nope([Plugin.x])) + 'if'";
  const found = (at: string) => {
    const name = nameAt(source, source.indexOf(at) + 1);
    return name === null ? null : (findReferenceItem(items, name)?.key ?? `none for ${name.name}`);
  };

  it.each([
    ['If(', 'entry:if'],
    ['SpeedKmh', 'input:DataCorePlugin.GameData.SpeedKmh'],
    ['and', 'entry:a and b'],
    ['true', 'entry:True and false'],
    ['variable.HELD', 'variable:held'],
    ['nope', 'none for nope'],
    ['Plugin.x', 'none for Plugin.x'],
  ])('%s', (at, key) => {
    expect(found(at)).toBe(key);
  });

  it('is nothing away from a name, or in a text', () => {
    expect(found('> 1')).toBeNull();
    expect(found("if'")).toBeNull();
  });
});

describe('referenceItems', () => {
  it('lists the variables once each, in their own group', () => {
    const [first] = groupReferenceItems(items);
    expect(first?.name).toBe('Dashboard variables');
    expect(first?.items.map((one) => one.name)).toEqual(['Held', 'a]b']);
    expect(groupReferenceItems(items).flatMap((group) => group.items)).toHaveLength(items.length);
  });
});
