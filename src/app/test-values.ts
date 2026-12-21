import type { TestValues } from '../live/compute-screen';

/** Every input missing, no cars and no hardware: what the live loop uses until the user can set values. */
export const NO_TEST_VALUES: TestValues = { inputs: new Map(), field: [], hardware: new Map() };
