import type { FormulaContext } from '../formula-context';
import { createFormulaMemory } from '../formula-memory';

/** A context with no inputs, no cars, no hardware values and a fresh memory at time 0. */
export function testFormulaContext(overrides: Partial<FormulaContext> = {}): FormulaContext {
  return {
    lookup: () => undefined,
    time: { nowMs: 0, memory: createFormulaMemory(), random: () => 0 },
    dashboard: { activeScreenName: null, rootDashboardScreenName: null, storedValues: new Map() },
    hardwareValues: new Map(),
    field: [],
    ...overrides,
  };
}
