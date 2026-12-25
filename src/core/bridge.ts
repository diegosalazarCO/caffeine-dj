// A bridge: a band of our own leads from one song to another, like a player on a launchpad. It picks up the beat of the first
// in its genre, plays on alone, and turns to the genre of the next one before that comes in. While it plays alone no song is
// heard, so the tempo can move without anything that it could drift away from.
//
// `routine.ts` chooses the way through the pads and `pads.ts` has them. The folder `bridge/` turns that into strokes.
import { balanced } from './bridge/balance.ts';
import { leaning, played } from './bridge/hands.ts';
import { turnsOf } from './bridge/part.ts';
import { perform } from './bridge/perform.ts';
import { seededRandom } from './lib/random.ts';
import { HPF_OFF_HZ, KILL_DB, type Lanes, type Plan, type Point, type Routine } from './plan.ts';
import { ROLL_BEATS } from './plans.ts';
import {
  choose,
  octaveBetween,
  SCORES,
  type BandHabits,
  type BridgeEnd,
  type Choice,
} from './routine.ts';

export { BRIDGE_BEATS_PER_BAR, turnsOf } from './bridge/part.ts';
export { routineWeights, type BandHabits, type BridgeEnd } from './routine.ts';

/** Below this tempo 4 bars are so long that 2 do. A bridge lasts 20 to 30 seconds, whatever the songs. */
const SLOW_BPM = 110;

/**
 * Bars that the band plays with a song of this tempo, and as many again in its genre alone: first with the live song, then
 * twice alone, and at last under the next one.
 */
export const barsWith = (bpm: number): 2 | 4 => (bpm < SLOW_BPM ? 2 : 4);

/**
 * The mix as data. The songs are never heard together. `routine` is for tests and for the listening scripts. Everything else
 * is still drawn.
 */
export function bridge(
  live: BridgeEnd,
  next: BridgeEnd,
  habits: BandHabits,
  routine?: Routine,
): Plan {
  // Not the numbers that the style of the mix was drawn with.
  const random = seededRandom(habits.seed ^ 0x5eed);
  const choice = choose(live, next, habits, random, routine);
  const { strokes, lit } = perform(live, next, choice);
  const inTime = balanced(strokes.map(leaning)).toSorted((a, b) => a.beat - b.beat);
  const [alone, , under, end] = turnsOf(live.bars, next.bars);
  return {
    style: 'bridge',
    beats: end,
    beatMatched: false,
    outgoing: leavingLanes(live, next, choice),
    incoming: arrivingLanes(live, next, choice),
    drums: {
      aloneBeats: [alone, under],
      hits: played(inTime, end, random),
      lanes: bandLanes(live, next),
      routine: choice.routine,
      lit,
    },
  };
}

/** The band opens up over the live song, or is there at once if that has already faded, and goes back under the next one. */
function bandLanes(live: BridgeEnd, next: BridgeEnd): Lanes {
  const [alone, , under, end] = turnsOf(live.bars, next.bars);
  const [fader, hpf] = live.fades ? [1, 150] : [0.8, 600];
  return {
    fader: [
      [0, fader, 'step'],
      [alone / 2, 1, 'linear'],
      [alone, 1, 'step'],
      [alone, 0.92, 'step'],
      [under, 0.92, 'step'],
      [end, 0.7, 'linear'],
    ],
    hpf: [
      [0, hpf, 'step'],
      [alone, 150, 'exponential'],
      [alone, HPF_OFF_HZ, 'step'],
    ],
  };
}

/** No repeat of the live song is heard for longer than this once it has gone, in beats. */
const LONGEST_ECHO = 6;

function leavingLanes(live: BridgeEnd, next: BridgeEnd, { exit }: Choice): Lanes {
  const [alone, turn] = turnsOf(live.bars, next.bars);
  const lanes: Lanes = {
    fader: [
      [0, 1, 'step'],
      [alone, 0, 'step'],
    ],
    // Thins out while the drums come in, so that they can drop.
    hpf: [
      [0, HPF_OFF_HZ, 'step'],
      [alone / 2, 60, 'exponential'],
      [alone, 200, 'exponential'],
    ],
  };
  if (exit === 'cut') return lanes;
  if (exit === 'roll') {
    const [whole, half, quarter] = ROLL_BEATS[live.isTriplet ? 'triplet' : 'straight'];
    // The last bar, or half of it where the parts are short.
    const beats = live.bars;
    return {
      ...lanes,
      roll: [
        [0, 0, 'step'],
        [alone - beats, whole, 'step'],
        [alone - beats / 2, half, 'step'],
        [alone - beats / 4, quarter, 'step'],
        [alone, 0, 'step'],
      ],
    };
  }
  // Its last beat goes into the echo, but not its bass: that would sound under ours.
  const thrown: Point[] = [
    [0, 0, 'step'],
    [alone - 1, 0.9, 'step'],
    [alone, 0, 'step'],
  ];
  return {
    ...lanes,
    midEcho: thrown,
    highEcho: thrown,
    echoFb: [
      [0, 0, 'step'],
      [alone - 1, 0.5, 'step'],
    ],
    echoOut: [
      [0, 1, 'step'],
      [alone, 1, 'step'],
      [alone + Math.min(LONGEST_ECHO, (turn - alone) / 2), 0, 'linear'],
    ],
  };
}

function arrivingLanes(live: BridgeEnd, next: BridgeEnd, { routine }: Choice): Lanes {
  const [, , under, end] = turnsOf(live.bars, next.bars);
  // One bass at a time: until the end it is ours. In a hush the band has none there, and no kick either.
  const bassFrom = routine === 'hush' ? under : end - 1 / 4;
  return {
    fader: [
      [0, 0, 'step'],
      [under, 0.6, 'step'],
      [end, 1, 'linear'],
    ],
    low: [
      [0, KILL_DB, 'step'],
      [bassFrom, KILL_DB, 'step'],
      [bassFrom + 1 / 4, 0, 'linear'],
    ],
    ...(SCORES[routine].teases && {
      hpf: [
        [0, 400, 'step'],
        [under, 400, 'step'],
        [(under + end) / 2, HPF_OFF_HZ, 'exponential'],
      ],
    }),
  };
}

/**
 * Length of each beat that the band plays alone. In the first half it speeds up or slows down, so that the next genre can
 * begin at its own tempo. If half or double that tempo is nearer, it goes there, and what changes at the turn is only how
 * the beats are counted. `heldBeats`: so many beats before the turn already have the last tempo, so that a pulse is even.
 */
export function aloneBeatsS(
  [fromBpm, toBpm]: readonly [number, number],
  [moving, resting]: readonly [number, number],
  heldBeats = 0,
): number[] {
  const nearBpm = toBpm / octaveBetween(fromBpm, toBpm);
  return Array.from({ length: moving + resting }, (_, beat) => {
    if (beat >= moving) return 60 / toBpm;
    const way = Math.min(1, (beat + 0.5) / (moving - heldBeats));
    return 60 / (fromBpm * (nearBpm / fromBpm) ** way);
  });
}
