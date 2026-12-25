import { UnstyledButton } from '@mantine/core';
import type { BindingProblem } from '../live/compute-screen';
import { ProblemSection } from './StatusLine';

interface Props {
  problems: readonly BindingProblem[];
  /** Null for a problem no item of the shown screen can be selected for. */
  itemPathOf: (problem: BindingProblem) => string | null;
  /** Selects the problem's item and opens its formula there. */
  onSelect: (path: string, problem: BindingProblem) => void;
}

/** The shown frame's problems; those about an item of the screen lead to it when clicked. */
export function FormulaProblems({ problems, itemPathOf, onSelect }: Props) {
  return (
    <ProblemSection label="Formula problems" count={problems.length}>
      {problems.length > 0 && (
        <ul>
          {problems.map((problem) => {
            const { file, screen, item, property, reason, widget, copy } = problem;
            const text = (
              <>
                {widget === undefined ? '' : `${widget} › `}
                {file} › {screen} › {copy === undefined ? '' : `${copy} › `}
                {item} › {property}: {reason}
              </>
            );
            const path = itemPathOf(problem);
            return (
              <li key={[file, screen, item, property, reason, widget, copy].join('\n')}>
                {path === null ? (
                  text
                ) : (
                  <UnstyledButton
                    fz="inherit"
                    td="underline"
                    ta="left"
                    style={{ verticalAlign: 'top' }}
                    onClick={() => {
                      onSelect(path, problem);
                    }}
                  >
                    {text}
                  </UnstyledButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </ProblemSection>
  );
}
