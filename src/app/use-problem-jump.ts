import { useState } from 'react';
import { formulaBinding } from '../model/edit-formula';
import type { FormulaSession } from './use-formula-session';
import type { InspectedItem } from './use-item-inspection';

interface Jump {
  readonly path: string;
  readonly property: string;
  readonly position: number | undefined;
}

/**
 * Opens a problem's formula once its item, selected at the same time, is the inspected one. A
 * property without a formula only has its item selected.
 */
export function useProblemJump(
  selectedPath: string | null,
  inspected: InspectedItem | null,
  session: FormulaSession,
): (jump: Jump) => void {
  const [jump, setJump] = useState<Jump | null>(null);
  if (jump !== null) {
    if (jump.path !== selectedPath) setJump(null);
    else if (inspected?.location.path === jump.path) {
      setJump(null);
      if (formulaBinding(inspected.item, jump.property) !== undefined) {
        session.open(jump.property, jump.position);
      }
    }
  }
  return setJump;
}
