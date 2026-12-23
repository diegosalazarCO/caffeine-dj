/**
 * Keeps a step from overlapping with itself. A call during a run starts another one after it, which
 * everybody who calls meanwhile shares: whoever awaits it knows that it began after their call.
 */
export function oneAtATime(step: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> = Promise.resolve();
  let next: Promise<void> | undefined;
  return () =>
    (next ??= running.then(() => {
      next = undefined;
      const run = step();
      running = run.catch(() => {});
      return run;
    }));
}
