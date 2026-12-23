import type { ScreenProblem } from '../live/screen-choice';
import { ProblemSection } from './StatusLine';

/** The screen formulas (`ScreenEnabledExpression`, `OverlayTriggerExpression`) the editor could not compute. */
export function ScreenProblems({ problems }: { problems: readonly ScreenProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <ProblemSection label="Screen formula problems" count={problems.length}>
      <ul>
        {problems.map(({ file, screen, property, reason }) => (
          <li key={[file, screen, property, reason].join('\n')}>
            {file} › {screen} › {property}: {reason}
          </li>
        ))}
      </ul>
    </ProblemSection>
  );
}
