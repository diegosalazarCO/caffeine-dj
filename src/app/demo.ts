import type { SetOptions } from '../core/conductor.ts';

/** The public demo: a visitor hears a mix after about a minute, and every song leaves at its cue. */
export const DEMO_OPTIONS: SetOptions = { maxSoloBars: 32, leaving: 'cooldown' };
