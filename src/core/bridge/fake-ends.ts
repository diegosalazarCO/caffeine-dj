// Made-up songs for the tests of the band. The app never imports this.
import { barsWith } from '../bridge.ts';
import { GENRES, type Genre } from '../genre.ts';
import type { Tonic } from '../key.ts';
import { seededRandom } from '../lib/random.ts';
import { TARGET_LUFS } from '../loudness.ts';
import type { BridgeEnd, Choice } from '../routine.ts';

export const C_MAJOR: Tonic = { tonic: 0, isMajor: true };

/** A plain song in C major. */
export const endOf = (genre: Genre, bpm: number, facts: Partial<BridgeEnd> = {}): BridgeEnd => ({
  ...{ genre, bpm, bars: barsWith(bpm), key: C_MAJOR, lufs: TARGET_LUFS },
  ...{ isTriplet: false, isCalm: false, lands: true, fades: false },
  ...facts,
});

/** A bridge in which every choice fell on the first option. */
export const choiceOf = (choice: Partial<Choice> = {}): Choice => ({
  ...{ routine: 'swap', exit: 'cut', turn: 'fill', landing: 'fill' },
  ...{ hook: { a: 0, b: 0 }, perc: { a: 0, b: 0 }, progression: { a: 0, b: 0 } },
  ...choice,
});

export const PAIRS = GENRES.flatMap((from) => GENRES.map((to) => [from, to] as const));

/** Songs of every kind: any tempo from 62 to 187, any key or none, in triplets, calm or fading away. */
export function pairOf(
  from: Genre,
  to: Genre,
  seed: number,
): readonly [live: BridgeEnd, next: BridgeEnd] {
  const random = seededRandom(seed * 7919 + PAIRS.findIndex(([a, b]) => a === from && b === to));
  const anyBpm = () => 62 + random() * 125;
  const any = (genre: Genre, bpm: number) => {
    const tonic = Math.floor(random() * 16);
    return endOf(genre, bpm, {
      key: tonic < 12 ? { tonic, isMajor: random() < 0.5 } : null,
      ...{ isTriplet: random() < 0.15, isCalm: random() < 0.1 },
      ...{ lands: random() < 0.7, fades: random() < 0.1, lufs: TARGET_LUFS + 6 * random() - 3 },
    });
  };
  const live = any(from, anyBpm());
  // Half of them go on at about the same tempo, or at half or double of it.
  const near =
    live.bpm * (0.95 + random() / 10) * (live.bpm > 124 ? 1 / 2 : random() < 0.5 ? 1 : 2);
  const isNear = random() < 0.5 && near >= 62 && near <= 187;
  return [live, any(to, isNear ? near : anyBpm())];
}
