import type { MusicalKey } from './track.ts';

/** At this confidence a key is as likely to clash as not, so a weaker guess changes nothing. */
const MIN_KEY_CONFIDENCE = 0.5;

/**
 * Whether two keys sound sour together: they are known and are not neighbours on the Camelot wheel.
 * Neighbours have the same number, or the same letter one step away.
 */
export function keysClash(a: MusicalKey | undefined, b: MusicalKey | undefined): boolean {
  const from = wheelPosition(a);
  const to = wheelPosition(b);
  if (!from || !to) return false;
  const steps = Math.abs(from.hour - to.hour);
  const distance = Math.min(steps, 12 - steps);
  return !(distance === 0 || (distance === 1 && from.ring === to.ring));
}

/** Semitones from C up to the first note of the scale, or null when the key is a guess. */
export function rootOf(key: MusicalKey | undefined): number | null {
  const position = wheelPosition(key);
  if (!position) return null;
  // One step on the wheel is a fifth. 8B is C major and 8A is A minor.
  const steps = (position.hour - 8) * 7 + (position.ring === 'A' ? 9 : 0);
  return ((steps % 12) + 12) % 12;
}

function wheelPosition(key: MusicalKey | undefined) {
  if (!key || key.confidence < MIN_KEY_CONFIDENCE) return null;
  const match = /^(1[0-2]|[1-9])([AB])$/.exec(key.camelot);
  return match && { hour: Number(match[1]), ring: match[2] };
}
