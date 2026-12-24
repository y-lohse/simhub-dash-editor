import { describe, expect, it } from 'vitest';
import { search, searchIndex, type Searchable } from './reference-search';

const entry = (name: string, summary: string, words = '', fullName = name): Searchable => ({
  name,
  fullName,
  summary,
  searchWords: words.split(' '),
});

const index = searchIndex(
  [
    entry('overtime', 'Counts seconds.', 'lap'),
    entry('elapsed', 'Time gone by.'),
    entry('timer', 'Returns the time of a lap.'),
    entry('driverbestlap', 'Returns a time.'),
    entry('lap', 'A lap.'),
    entry('SpeedKmh', 'Speed (km/h)', '', 'DataCorePlugin.GameData.SpeedKmh'),
    entry('Flag_Yellow', 'Yellow flag shown'),
    entry('round', 'Rounds a number.'),
    entry('abs', 'Returns a number without its sign.'),
    entry('température', 'Température.'),
    // More accents than the one typing mistake that is forgiven.
    entry('accéléré', 'Accéléré.'),
  ],
  (value) => value,
);
const names = (query: string) => search(index, query).map((found) => found.name);

describe('search', () => {
  it('puts names first, then summaries, then search words', () => {
    // Exact name, names holding it (shortest first), a summary word, a search word.
    expect(names('lap')).toEqual(['lap', 'elapsed', 'driverbestlap', 'timer', 'overtime']);
  });

  it('finds a summary word', () => {
    expect(names('gone')).toEqual(['elapsed']);
  });

  it.each([
    ['rond', 'round'],
    ['roumd', 'round'],
    ['ruond', 'round'],
    ['roundd', 'round'],
    ['abd', 'abs'],
    ['sped', 'SpeedKmh'],
    ['bestlpa', 'driverbestlap'],
  ])('finds a name despite one typing mistake: %s', (query, name) => {
    expect(names(query)).toContain(name);
  });

  it.each([
    ['SPEED KMH', 'SpeedKmh'],
    ['speedkmh', 'SpeedKmh'],
    ['flag yellow', 'Flag_Yellow'],
    ['temperature', 'température'],
    ['accelere', 'accéléré'],
    ['dríver best lap', 'driverbestlap'],
    ['DataCorePlugin.GameData.SpeedKmh', 'SpeedKmh'],
  ])('ignores case, accents and spaces: %s', (query, name) => {
    expect(names(query)[0]).toBe(name);
  });

  it('finds words written in another order', () => {
    expect(names('number rounds')).toEqual(['round']);
  });

  it('finds nothing for nothing alike, two mistakes, or no query', () => {
    expect(names('zzzz')).toEqual([]);
    expect(names('rnd')).toEqual([]);
    expect(names('  ')).toEqual([]);
  });
});
