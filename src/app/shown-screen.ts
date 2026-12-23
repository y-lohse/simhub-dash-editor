import type { ScreenChoice, ScreenProblem } from '../live/screen-choice';

/** A screen of one of the open package's files. */
export interface ScreenRef {
  readonly fileName: string;
  readonly screenIndex: number;
}

/** What the app shows of the main file's automatic screen choice. */
export interface AutoChoice {
  /** The screen Auto shows, in the main file; null when it has no screens. */
  readonly screenIndex: number | null;
  readonly problems: readonly ScreenProblem[];
}

/** `shown` itself when `choice` would show the same; otherwise the new one. */
export function nextAutoChoice(shown: AutoChoice | null, choice: ScreenChoice): AutoChoice {
  if (
    shown !== null &&
    shown.screenIndex === choice.screenIndex &&
    shown.problems.length === choice.problems.length &&
    shown.problems.every((problem, i) => {
      const other = choice.problems[i];
      return (
        other !== undefined &&
        problem.file === other.file &&
        problem.screen === other.screen &&
        problem.property === other.property &&
        problem.reason === other.reason
      );
    })
  ) {
    return shown;
  }
  return { screenIndex: choice.screenIndex, problems: choice.problems };
}

export function sameScreen(a: ScreenRef | null, b: ScreenRef | null): boolean {
  return a?.fileName === b?.fileName && a?.screenIndex === b?.screenIndex;
}
