import type { Command, RunningBuild } from './state.ts';

/**
 * Ends a build where the music under it changes course or stops, if it would run past that. Its roll
 * was timed for the beats that would have followed.
 */
export function cutBuild(
  build: RunningBuild | null,
  atS: number,
): readonly [RunningBuild | null, readonly Command[]] {
  if (!build || build.endS <= atS) return [build, []];
  return [{ ...build, endS: atS }, [{ type: 'endBuild', atS }]];
}
