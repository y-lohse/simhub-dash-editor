import { expect, it } from 'vitest';
import { ANY_TEXT, textPattern } from './text-pattern';

const names = ['gear1', 'gear2', 'gear.on', 'Flag', 'other'];

it.each<[string, string[]]>([
  ["'gear1'", ['gear1']],
  ["'gear' + [Gear]", ['gear1', 'gear2', 'gear.on']],
  ["'GEAR' + 1", ['gear1']],
  ["[On] ? 'flag' : 'gear2'", ['gear2', 'Flag']],
  ["if([On], 'flag', isnull([X], 'other'))", names],
  ["if([On], 'flag', [variable.Mine])", ['gear2', 'Flag']],
  ["'gear.o' + 'n'", ['gear.on']],
  ['[Name]', names],
  ['1 +', names],
  ['1 + 2', names],
  ["'none'", []],
])('%s can give %j', (source, given) => {
  const pattern = textPattern(source, (name) => (name === 'Mine' ? 'gear2' : ANY_TEXT));
  const regex = new RegExp(`^(?:${pattern})$`, 'i');
  expect(names.filter((name) => regex.test(name))).toEqual(given);
});
