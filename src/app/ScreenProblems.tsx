import type { ScreenProblem } from '../live/screen-choice';

/** The screen formulas (`ScreenEnabledExpression`) the editor could not compute. */
export function ScreenProblems({ problems }: { problems: readonly ScreenProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <section aria-label="Screen formula problems">
      <h3>Screen formula problems ({problems.length})</h3>
      <ul>
        {problems.map(({ file, screen, reason }) => (
          <li key={[file, screen, reason].join('\n')}>
            {file} › {screen} › ScreenEnabledExpression: {reason}
          </li>
        ))}
      </ul>
    </section>
  );
}
