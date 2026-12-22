import { describe, expect, it } from 'vitest';
import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';
import { addCar, makePlayer, moveCar, removeCar, renumbered, updateCar } from './field-of-cars';

const names = (field: readonly LeaderboardCar[]) => field.map((car) => car.name);
const positions = (field: readonly LeaderboardCar[]) =>
  field.map((car) => [car.position, car.classPosition]);
const players = (field: readonly LeaderboardCar[]) =>
  field.flatMap((car, index) => (car.isPlayer ? [index] : []));

// Classes alternate LMP2, GT3, LMP2… and the fourth car (index 3) is the player.
const generated = createDefaultLeaderboardField();

describe('renumbered', () => {
  it('numbers positions by row and class positions by row within each class', () => {
    const shuffled = [generated[1], generated[4], generated[0]].filter((car) => car !== undefined);
    expect(positions(renumbered(shuffled))).toEqual([
      [1, 1],
      [2, 1],
      [3, 2],
    ]);
  });

  it('counts cars without a class as one class', () => {
    const field = generated.slice(0, 3).map((car) => ({ ...car, className: null }));
    expect(positions(renumbered(field))).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it('keeps cars whose positions already match', () => {
    const field = renumbered(generated);
    expect(field[2]).toBe(generated[2]);
  });
});

describe('addCar', () => {
  it('appends a named copy of the last car, not the player, at the next position', () => {
    const field = addCar(generated);
    expect(field).toHaveLength(7);
    const added = field[6];
    expect(added).toMatchObject({
      name: 'Car 7',
      shortName: 'Car 7',
      id: 'test-7',
      position: 7,
      classPosition: 4,
      isPlayer: false,
      className: generated[5]?.className,
      bestLapTime: generated[5]?.bestLapTime,
    });
    expect(players(field)).toEqual([3]);
  });

  it('picks an id no other car has', () => {
    const field = addCar(removeCar(generated, 0));
    expect(field.map((car) => car.id)).toEqual([
      'test-2',
      'test-3',
      'test-4',
      'test-5',
      'test-6',
      'test-7',
    ]);
  });

  it('starts an empty field with a generated car', () => {
    const [car] = addCar([]);
    expect(car).toMatchObject({ name: 'Car 1', position: 1, classPosition: 1, isPlayer: false });
    expect(car?.className).toBe(generated[0]?.className);
  });
});

describe('removeCar', () => {
  it('removes the row and closes the gap in the positions', () => {
    const field = removeCar(generated, 1);
    expect(names(field)).toEqual(['Maya Reed', 'Eva Stone', 'Alex Cruz', 'Sam Bell', 'Nora Fox']);
    expect(positions(field)).toEqual([
      [1, 1],
      [2, 2],
      [3, 1],
      [4, 3],
      [5, 2],
    ]);
  });

  it('leaves no player when the player is removed', () => {
    expect(players(removeCar(generated, 3))).toEqual([]);
  });
});

describe('makePlayer', () => {
  it('makes the chosen car the only player', () => {
    expect(players(makePlayer(generated, 1))).toEqual([1]);
    expect(players(makePlayer(generated, 3))).toEqual([3]);
  });

  it('keeps the position fields', () => {
    expect(positions(makePlayer(generated, 0))).toEqual(positions(generated));
  });
});

describe('moveCar', () => {
  it('moves a car up to the row of the new position and renumbers', () => {
    const field = moveCar(generated, 3, 1);
    expect(names(field)).toEqual([
      'Alex Cruz',
      'Maya Reed',
      'Leon Park',
      'Eva Stone',
      'Sam Bell',
      'Nora Fox',
    ]);
    expect(positions(field)).toEqual([
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 2],
      [5, 3],
      [6, 3],
    ]);
    expect(players(field)).toEqual([0]);
  });

  it('moves a car down', () => {
    expect(names(moveCar(generated, 0, 3)).slice(0, 4)).toEqual([
      'Leon Park',
      'Eva Stone',
      'Maya Reed',
      'Alex Cruz',
    ]);
  });

  it('clamps the position to the field', () => {
    expect(names(moveCar(generated, 0, 99)).at(-1)).toBe('Maya Reed');
    expect(names(moveCar(generated, 5, 0))[0]).toBe('Nora Fox');
  });
});

describe('updateCar', () => {
  it('replaces the car at the row', () => {
    const car = generated[0];
    if (car === undefined) throw new Error('no car');
    const field = updateCar(generated, 0, { ...car, name: 'Ada Vance' });
    expect(names(field)[0]).toBe('Ada Vance');
    expect(field.slice(1)).toEqual(generated.slice(1));
  });

  it('renumbers class positions when a class changes', () => {
    const car = generated[1];
    if (car === undefined) throw new Error('no car');
    const field = updateCar(generated, 1, { ...car, className: 'LMP2' });
    expect(positions(field).map(([, classPosition]) => classPosition)).toEqual([1, 2, 3, 1, 4, 2]);
  });

  it('keeps the position by row even when an edit says otherwise', () => {
    const car = generated[2];
    if (car === undefined) throw new Error('no car');
    expect(updateCar(generated, 2, { ...car, position: 9 })[2]?.position).toBe(3);
  });
});
