import { HPF_OFF_HZ, KILL_DB, type Plan, type Point } from './plan.ts';
import type { BeatsPerBar, Feel } from './track.ts';

/** A bass swap takes the last quarter beat before the line, so the new kick lands at full weight. */
const SWAP_BEATS = 1 / 4;

/** Lengths of a tightening roll, in beats. Halves and quarters would fight a triplet feel. */
export const ROLL_BEATS: Readonly<Record<Feel, readonly [number, number, number, number]>> = {
  straight: [1, 1 / 2, 1 / 4, 1 / 8],
  triplet: [1, 1 / 3, 1 / 6, 1 / 6],
};

/** Long equal-power crossfade. The basslines change places on the middle downbeat. */
export function blend(bars: 8 | 16, beatsPerBar: BeatsPerBar): Plan {
  const end = bars * beatsPerBar;
  const middle = end / 2;
  const thinOut: Point[] = [
    [0, 0, 'step'],
    [middle, 0, 'step'],
    [end, -12, 'linear'],
  ];
  return {
    style: 'blend',
    beats: end,
    beatMatched: true,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'cosine'],
      ],
      low: [
        [0, 0, 'step'],
        [middle - SWAP_BEATS, 0, 'step'],
        [middle, KILL_DB, 'linear'],
      ],
      mid: thinOut,
      high: thinOut,
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [end, 1, 'sine'],
      ],
      low: [
        [0, KILL_DB, 'step'],
        [middle - SWAP_BEATS, KILL_DB, 'step'],
        [middle, 0, 'linear'],
      ],
      mid: [
        [0, -12, 'step'],
        [middle, 0, 'linear'],
      ],
      high: [
        [0, -12, 'step'],
        [middle / 2, 0, 'linear'],
      ],
    },
  };
}

/** The live track thins out into a breakdown, then the next one drops. */
export function sweep(bars: 8 | 16, beatsPerBar: BeatsPerBar): Plan {
  const end = bars * beatsPerBar;
  const middle = end / 2;
  return {
    style: 'sweep',
    beats: end,
    beatMatched: true,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'step'],
      ],
      // No higher than 500 Hz: at 1.5 kHz it sounded as if the music had stopped.
      hpf: [
        [0, HPF_OFF_HZ, 'step'],
        [middle, 100, 'exponential'],
        [end, 500, 'exponential'],
      ],
      flDepth: [
        [0, 0, 'step'],
        [end, 0.8, 'linear'],
      ],
      flFb: [
        [0, 0, 'step'],
        [middle, 0, 'step'],
        [end, 0.7, 'linear'],
      ],
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [middle, 0, 'step'],
        [end - beatsPerBar, 0.5, 'linear'],
        [end, 1, 'step'],
      ],
      ...highsOnlyUntil(end),
    },
  };
}

/** The live track is caught in a roll that tightens over the last quarter of the mix. */
export function glitch(bars: 8 | 16, beatsPerBar: BeatsPerBar, feel: Feel): Plan {
  const end = bars * beatsPerBar;
  const roll = end / 4;
  const [whole, half, quarter, eighth] = ROLL_BEATS[feel];
  return {
    style: 'glitch',
    beats: end,
    beatMatched: true,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'step'],
      ],
      hpf: [
        [0, HPF_OFF_HZ, 'step'],
        [end - roll, HPF_OFF_HZ, 'step'],
        [end, 250, 'exponential'],
      ],
      roll: [
        [0, 0, 'step'],
        [end - roll, whole, 'step'],
        [end - roll / 2, half, 'step'],
        [end - roll / 4, quarter, 'step'],
        [end - roll / 8, eighth, 'step'],
        [end, 0, 'step'],
      ],
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [end - roll, 0.5, 'linear'],
        [end - roll, 0, 'step'],
        [end, 1, 'step'],
      ],
      ...highsOnlyUntil(end),
    },
  };
}

/** The live track stops like a record, then the next one starts. For beats that cannot overlap. */
export function brakeCut(beatsPerBar: BeatsPerBar): Plan {
  const end = beatsPerBar;
  return {
    style: 'brakeCut',
    beats: end,
    beatMatched: false,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end - 1 / 4, 1, 'step'],
        [end, 0, 'linear'],
      ],
      brake: [
        [0, 0, 'step'],
        [end - 2, 0, 'step'],
        [end, 1, 'linear'],
      ],
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [end, 1, 'step'],
      ],
    },
  };
}

/** Hard swap on a downbeat. */
export const dropCut: Plan = {
  style: 'dropCut',
  beats: 0,
  beatMatched: false,
  outgoing: { fader: [[0, 0, 'step']] },
  incoming: { fader: [[0, 1, 'step']] },
};

/** Second of `safeFade` at which the next track starts. */
export const SAFE_FADE_ENTRY_S = 1;

/** Plain crossfade for a track whose beat we do not trust, so it is counted in seconds. */
export const safeFade: Plan = {
  style: 'safeFade',
  beats: 4,
  beatMatched: false,
  outgoing: {
    fader: [
      [0, 1, 'step'],
      [4, 0, 'cosine'],
    ],
    low: [
      [0, 0, 'step'],
      [1 / 4, KILL_DB, 'linear'],
    ],
  },
  incoming: {
    fader: [
      [0, 0, 'step'],
      [SAFE_FADE_ENTRY_S, 0, 'step'],
      [4, 1, 'sine'],
    ],
    low: [
      [0, KILL_DB, 'step'],
      [2 - 1 / 4, KILL_DB, 'step'],
      [2, 0, 'linear'],
    ],
  },
};

function highsOnlyUntil(beat: number) {
  const silent: Point[] = [
    [0, KILL_DB, 'step'],
    [beat, 0, 'step'],
  ];
  return { low: silent, mid: silent };
}
