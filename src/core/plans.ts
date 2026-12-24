import { HPF_OFF_HZ, KILL_DB, type Plan, type Point } from './plan.ts';
import type { BeatsPerBar, Feel } from './track.ts';

/** A bass swap takes the last quarter beat before the line, so the new kick lands at full weight. */
const SWAP_BEATS = 1 / 4;

/** Lengths of a tightening roll, in beats. Halves and quarters would fight a triplet feel. */
export const ROLL_BEATS: Readonly<Record<Feel, readonly [number, number, number, number]>> = {
  straight: [1, 1 / 2, 1 / 4, 1 / 8],
  triplet: [1, 1 / 3, 1 / 6, 1 / 6],
};

/** Beats between two repeats of an echo. Off the beat, so that they are heard between the strokes of the next song. */
export const ECHO_BEATS: Readonly<Record<Feel, number>> = { straight: 3 / 4, triplet: 2 / 3 };

/** What both faders hold in the middle of a blend. With equal power it was 0.71, and the music sank there. */
const BLEND_MIDDLE = 0.9;

/** Long crossfade. The basslines change places on the middle downbeat. */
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
        [middle, BLEND_MIDDLE, 'linear'],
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
        [middle, BLEND_MIDDLE, 'sine'],
        [end, 1, 'linear'],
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

/**
 * The songs change places band by band: the treble first, the bass on the middle downbeat, then voices and guitars.
 * Each band of the live one leaves with an echo. No band ever has two songs in it for long, so even two
 * melodies that would clash can pass each other.
 */
export function relay(bars: 8 | 16, beatsPerBar: BeatsPerBar): Plan {
  const end = bars * beatsPerBar;
  const highs = end / 4;
  // On T1 it came too late: until then there was only the old bass, and many songs end without one.
  const lows = end / 2;
  const mids = (end * 5) / 8;
  return {
    style: 'relay',
    beats: end,
    beatMatched: true,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'step'],
      ],
      high: openUntil(highs),
      low: openUntil(lows),
      mid: openUntil(mids),
      highEcho: lastBeatBefore(highs, 0.7),
      lowEcho: lastBeatBefore(lows, 0.7),
      midEcho: lastBeatBefore(mids, 0.7),
      echoFb: [
        [0, 0, 'step'],
        [highs - 1, 0.5, 'step'],
      ],
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [highs, 1, 'sine'],
      ],
      high: [
        [0, -12, 'step'],
        [highs, 0, 'linear'],
      ],
      low: [
        [0, KILL_DB, 'step'],
        [lows, 0, 'step'],
      ],
      mid: [
        [0, KILL_DB, 'step'],
        // Quietly under the old ones, because the new bass alone left a gap.
        [lows, -12, 'step'],
        [mids, -3, 'linear'],
        [mids, 0, 'step'],
      ],
    },
  };
}

/** How long the repeats are heard alone, before the next song drops. */
const ECHO_ALONE_BEATS = 2;

/**
 * The live track dissolves into its own repeats. For two beats there is little else, then the next one drops. With a
 * whole bar of that, or of no bass, real songs fell into a hole of 10 LU. The bass leaves without an echo: one of its
 * repeats would land on the first kick of the next song.
 */
export function echo(bars: 8 | 16, beatsPerBar: BeatsPerBar): Plan {
  const end = bars * beatsPerBar;
  const gone = end - ECHO_ALONE_BEATS;
  const thrown = end - 2 * beatsPerBar;
  const intoEcho: Point[] = [
    [0, 0, 'step'],
    [thrown, 0, 'step'],
    [gone, 0.9, 'linear'],
    [gone, 0, 'step'],
  ];
  return {
    style: 'echo',
    beats: end,
    beatMatched: true,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'step'],
      ],
      low: openUntil(gone),
      mid: openUntil(gone),
      high: openUntil(gone),
      midEcho: intoEcho,
      highEcho: intoEcho,
      echoFb: [
        [0, 0, 'step'],
        [thrown, 0.7, 'step'],
      ],
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [end / 2, 0, 'step'],
        [end - beatsPerBar, 0.7, 'linear'],
        [end, 1, 'step'],
      ],
      ...highsOnlyUntil(end),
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
      // No higher: many real songs live below that, and at 500 Hz nothing was left of them.
      hpf: [
        [0, HPF_OFF_HZ, 'step'],
        [middle, 100, 'exponential'],
        [end, 250, 'exponential'],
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

/**
 * Two beats of the live track go into its echo, which rings on alone and under the first bar of the next one.
 * Repeats have no beat that could fight, so the tempos do not have to match.
 */
export function echoCut(beatsPerBar: BeatsPerBar): Plan {
  const end = beatsPerBar;
  const gone = end - 2;
  const intoEcho: Point[] = [
    [0, 0, 'step'],
    [gone, 0.9, 'linear'],
    [gone, 0, 'step'],
  ];
  return {
    style: 'echoCut',
    beats: end,
    beatMatched: false,
    outgoing: {
      fader: [
        [0, 1, 'step'],
        [end, 0, 'step'],
      ],
      low: openUntil(gone),
      mid: openUntil(gone),
      high: openUntil(gone),
      midEcho: intoEcho,
      highEcho: intoEcho,
      echoFb: [
        [0, 0, 'step'],
        [1 / 4, 0.6, 'step'],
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

/** Hard swap on a downbeat. It can come in the middle of a touch, so the echo has to stop as well. */
export const dropCut: Plan = {
  style: 'dropCut',
  beats: 0,
  beatMatched: false,
  outgoing: {
    fader: [[0, 0, 'step']],
    echoFb: [[0, 0, 'step']],
    echoOut: [[0, 0, 'step']],
  },
  incoming: { fader: [[0, 1, 'step']] },
};

// Fades are for a track whose beat we do not trust, so they are counted in seconds.

/** Second of a fade at which the next track starts. */
export const FADE_ENTRY_S = 1;

/** Plain crossfade. */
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
      [FADE_ENTRY_S, 0, 'step'],
      [4, 1, 'sine'],
    ],
    low: [
      [0, KILL_DB, 'step'],
      [2 - 1 / 4, KILL_DB, 'step'],
      [2, 0, 'linear'],
    ],
  },
};

/** As `safeFade`, but the live track goes sooner and leaves its repeats behind. */
export const echoFade: Plan = {
  style: 'echoFade',
  beats: 4,
  beatMatched: false,
  outgoing: {
    fader: [
      [0, 1, 'step'],
      [2.5, 0, 'cosine'],
      [4, 0, 'step'],
    ],
    low: safeFade.outgoing.low!,
    midEcho: [
      [0, 0, 'step'],
      [1, 0.8, 'linear'],
      [2.5, 0, 'linear'],
    ],
    highEcho: [
      [0, 0, 'step'],
      [1, 0.8, 'linear'],
      [2.5, 0, 'linear'],
    ],
    echoFb: [
      [0, 0, 'step'],
      [1 / 4, 0.6, 'step'],
    ],
  },
  incoming: safeFade.incoming,
};

/** The live track goes under water: first its treble, then the voices, and its bass when the next one's comes. */
export const sinkFade: Plan = {
  style: 'sinkFade',
  beats: 6,
  beatMatched: false,
  outgoing: {
    fader: [
      [0, 1, 'step'],
      [5, 1, 'step'],
      [6, 0, 'linear'],
    ],
    high: [
      [0, 0, 'step'],
      [2, -24, 'linear'],
      [3, KILL_DB, 'linear'],
    ],
    mid: [
      [0, 0, 'step'],
      [1, 0, 'step'],
      [4, -24, 'linear'],
      [5, KILL_DB, 'linear'],
    ],
    low: openUntil(5),
  },
  incoming: {
    fader: [
      [0, 0, 'step'],
      [FADE_ENTRY_S, 0, 'step'],
      [5, 1, 'sine'],
    ],
    low: [
      [0, KILL_DB, 'step'],
      [5 - SWAP_BEATS, KILL_DB, 'step'],
      [5, 0, 'linear'],
    ],
  },
};

/** For a band of the live track, or all of it, that is gone from this beat on. */
function openUntil(beat: number): Point[] {
  return [
    [0, 0, 'step'],
    [beat - SWAP_BEATS, 0, 'step'],
    [beat, KILL_DB, 'linear'],
  ];
}

/** Sends the last beat of a band into the echo, so that it rings on when the band is closed. */
function lastBeatBefore(beat: number, amount: number): Point[] {
  return [
    [0, 0, 'step'],
    [beat - 1, amount, 'step'],
    [beat, 0, 'step'],
  ];
}

function highsOnlyUntil(beat: number) {
  const silent: Point[] = [
    [0, KILL_DB, 'step'],
    [beat, 0, 'step'],
  ];
  return { low: silent, mid: silent };
}
