import type { FormulaValue } from './values';

export interface FormulaTime {
  readonly nowMs: number;
  readonly memory: FormulaMemory;
  /** Samples in [0, 1), for `rand`. */
  readonly random: () => number;
}

interface ChangeSample {
  readonly value: FormulaValue;
  readonly since?: number;
}

export interface FormulaMemory {
  readonly blinkStarts: Map<string, number>;
  readonly changes: Map<string, ChangeSample>;
  readonly timerStarts: Map<number, number>;
  readonly scrollStarts: Map<number, { text: string; start: number }>;
}

/** The entries themselves are never changed, only replaced. */
export function copyFormulaMemory(memory: FormulaMemory): FormulaMemory {
  return {
    blinkStarts: new Map(memory.blinkStarts),
    changes: new Map(memory.changes),
    timerStarts: new Map(memory.timerStarts),
    scrollStarts: new Map(memory.scrollStarts),
  };
}

export function createFormulaMemory(): FormulaMemory {
  return {
    blinkStarts: new Map(),
    changes: new Map(),
    timerStarts: new Map(),
    scrollStarts: new Map(),
  };
}
