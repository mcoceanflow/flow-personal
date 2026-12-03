/**
 * Rules for parents and their steps, kept free of React so they can be tested.
 */

/**
 * After ticking (or unticking) one step, should the parent be done? Yes exactly when every
 * step is done: finishing the last step finishes the parent, unticking any reopens it.
 */
export function parentDoneAfterToggle(
  steps: { id: string; done: boolean }[],
  toggledId: string,
  nowDone: boolean,
) {
  return steps.length > 0 && steps.every((s) => (s.id === toggledId ? nowDone : s.done));
}

/** Share of steps done, 0-1, for the progress pie. */
export function stepProgress(steps: { done: boolean }[]): number {
  return steps.length ? steps.filter((s) => s.done).length / steps.length : 0;
}
