import { KILL_DB, type Lanes } from './plan.ts';
import { ROLL_BEATS } from './plans.ts';
import { drawnInTurn } from './lib/random.ts';
import { isCalm } from './style.ts';
import type { BeatGrid, TrackAnalysis } from './track.ts';

/** What the DJ does with a song that plays alone, just before it gets fuller. */
export type TouchStyle = 'throw' | 'bassOut' | 'riser' | 'stutter';

/** A small tension that is let go on a downbeat, as pure data. Only for the deck that is alone. */
export interface Touch {
  readonly style: TouchStyle;
  /** Length. Everything is neutral again from here on, but for an echo that rings out. */
  readonly beats: number;
  readonly lanes: Lanes;
}

const TOUCHES: Readonly<Record<TouchStyle, (grid: BeatGrid) => Omit<Touch, 'style'>>> = {
  /** The last beat of the voices and the treble comes back a few times, over the new part. */
  throw: () => ({
    beats: 1,
    lanes: {
      midEcho: [
        [0, 0.6, 'step'],
        [1, 0, 'step'],
      ],
      highEcho: [
        [0, 0.6, 'step'],
        [1, 0, 'step'],
      ],
      echoFb: [[0, 0.45, 'step']],
    },
  }),

  /** The bass echoes away and is missing for a bar, so that it is an event when it comes back. */
  bassOut: ({ beatsPerBar }) => ({
    beats: beatsPerBar + 1,
    lanes: {
      low: [
        [0, 0, 'step'],
        [3 / 4, 0, 'step'],
        [1, KILL_DB, 'linear'],
        [beatsPerBar + 1, 0, 'step'],
      ],
      lowEcho: [
        [0, 0.7, 'step'],
        [1, 0, 'step'],
      ],
      echoFb: [[0, 0.45, 'step']],
    },
  }),

  /** The song gets thinner for two bars, and is whole again at once. */
  riser: ({ beatsPerBar }) => {
    const end = 2 * beatsPerBar;
    return {
      beats: end,
      lanes: {
        hpf: [
          [0, 20, 'step'],
          [end, 350, 'exponential'],
          [end, 20, 'step'],
        ],
      },
    };
  },

  /** The last two beats stumble. */
  stutter: ({ feel }) => ({
    beats: 2,
    lanes: {
      roll: [
        [0, ROLL_BEATS[feel][1], 'step'],
        [1, ROLL_BEATS[feel][2], 'step'],
        [2, 0, 'step'],
      ],
    },
  }),
};

/** A touch of so many beats at most, and not the same as the last one if there is another. Null if all are longer. */
export function chooseTouch(
  track: TrackAnalysis,
  { last, maxBeats }: { readonly last: TouchStyle | null; readonly maxBeats: number },
  random: () => number,
): Touch | null {
  const touches = (Object.keys(TOUCHES) as TouchStyle[])
    .map((style): Touch => ({ style, ...TOUCHES[style](track.grid) }))
    .filter(({ style, beats }) => beats <= maxBeats && !(style === 'stutter' && isCalm(track)));
  const chance = ({ style }: Touch) => {
    if (style === last) return 0;
    // Everybody notices this one.
    return style === 'stutter' ? 0.5 : 1;
  };
  return drawnInTurn(touches, chance, random)[0] ?? null;
}
