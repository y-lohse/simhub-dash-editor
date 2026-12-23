import type { ScreenProblem } from '../live/screen-choice';

/** The screen formulas (`ScreenEnabledExpression`, `OverlayTriggerExpression`) the editor could not compute. */
export function ScreenProblems({ problems }: { problems: readonly ScreenProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <section aria-label="Screen formula problems">
      <h3>Screen formula problems ({problems.length})</h3>
      <ul>
        {problems.map(({ file, screen, property, reason }) => (
          <li key={[file, screen, property, reason].join('\n')}>
            {file} › {screen} › {property}: {reason}
          </li>
        ))}
      </ul>
    </section>
  );
}
