import { UnstyledButton } from '@mantine/core';
import type { BindingProblem } from '../live/compute-screen';

interface Props {
  problems: readonly BindingProblem[];
  /** Null for a problem no item of the shown screen can be selected for. */
  itemPathOf: (problem: BindingProblem) => string | null;
  onSelectItem: (path: string) => void;
}

/** The shown frame's problems; those about an item of the screen select it when clicked. */
export function FormulaProblems({ problems, itemPathOf, onSelectItem }: Props) {
  return (
    <section aria-label="Formula problems">
      <h3>Formula problems ({problems.length})</h3>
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
                      onSelectItem(path);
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
    </section>
  );
}
