import { createDefaultLeaderboardField, type LeaderboardCar } from '../formula/leaderboard-field';

/**
 * `field` with each car's `position` set to its row and `classPosition` to its rank among the cars
 * of the same `className`, in row order.
 */
export function renumbered(field: readonly LeaderboardCar[]): LeaderboardCar[] {
  const classCounts = new Map<string | null, number>();
  return field.map((car, index) => {
    const classPosition = (classCounts.get(car.className) ?? 0) + 1;
    classCounts.set(car.className, classPosition);
    return car.position === index + 1 && car.classPosition === classPosition
      ? car
      : { ...car, position: index + 1, classPosition };
  });
}

/** A car added at the end: a copy of the last one (or of a generated one) under a new name. */
export function addCar(field: readonly LeaderboardCar[]): LeaderboardCar[] {
  const template = field.at(-1) ?? createDefaultLeaderboardField()[0];
  if (template === undefined) throw new Error('The generated field has no cars');
  const ids = new Set(field.map((car) => car.id));
  let number = field.length + 1;
  while (ids.has(`test-${String(number)}`)) number++;
  const name = `Car ${String(field.length + 1)}`;
  return renumbered([
    ...field,
    { ...template, name, shortName: name, id: `test-${String(number)}`, isPlayer: false },
  ]);
}

export function removeCar(field: readonly LeaderboardCar[], index: number): LeaderboardCar[] {
  return renumbered(field.filter((_, row) => row !== index));
}

/** Makes the car at `index` the only player. */
export function makePlayer(field: readonly LeaderboardCar[], index: number): LeaderboardCar[] {
  return field.map((car, row) =>
    car.isPlayer === (row === index) ? car : { ...car, isPlayer: row === index },
  );
}

/** Moves the car at `index` to the row of `position` (one-based, clamped to the field). */
export function moveCar(
  field: readonly LeaderboardCar[],
  index: number,
  position: number,
): LeaderboardCar[] {
  const car = field[index];
  if (car === undefined) return [...field];
  const rest = field.filter((_, row) => row !== index);
  const to = Math.min(Math.max(Math.round(position) - 1, 0), rest.length);
  return renumbered([...rest.slice(0, to), car, ...rest.slice(to)]);
}

/** Replaces the car at `index`, keeping class positions consistent with a changed class. */
export function updateCar(
  field: readonly LeaderboardCar[],
  index: number,
  car: LeaderboardCar,
): LeaderboardCar[] {
  return renumbered(field.map((current, row) => (row === index ? car : current)));
}
