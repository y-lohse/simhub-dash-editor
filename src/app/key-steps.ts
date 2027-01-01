interface StepKey {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** What a key in a number field adds: 1 for Up, -1 for Down, ten times that with Shift. */
export function keySteps({ key, shiftKey, altKey, ctrlKey, metaKey }: StepKey): number | null {
  // Those are the browser's.
  if (altKey || ctrlKey || metaKey || (key !== 'ArrowUp' && key !== 'ArrowDown')) return null;
  return (key === 'ArrowUp' ? 1 : -1) * (shiftKey ? 10 : 1);
}
