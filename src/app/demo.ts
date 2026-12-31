import type { NightBook } from '../core/jam/ports.ts';
import { MOODS, type Mood } from '../core/mood.ts';
import type { SessionOptions } from './session.ts';

/**
 * The Selector in the public demo: a visitor hears a mix after about a minute, and every song leaves at its cue. Somebody
 * who only looks in does not wait for a song to end, so a new mood is heard within seconds. With this seed the first six
 * handovers are six different ones, and the first is a gentle one.
 */
export const DEMO_OPTIONS: SessionOptions = {
  maxSoloBars: 32,
  leaving: 'cooldown',
  turnsAtOnce: true,
  seed: 255,
};

/**
 * The moods that the songs of the demo have. Known before the songs arrive, so that no tile comes or goes under a
 * finger. Nothing bright and carefree is among them.
 */
export const DEMO_MOODS: readonly Mood[] = MOODS.filter((mood) => mood !== 'sunny');

/**
 * The demo keeps nothing in the browser of a visitor, neither what they chose nor what they heard. Everybody who opens it
 * meets the Remixer first, and each evening is drawn anew in any case.
 */
export const NO_NIGHTS: NightBook = { past: () => [], keep: () => {} };
