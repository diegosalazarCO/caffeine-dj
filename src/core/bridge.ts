// A bridge: a band of our own leads from one song to another. It picks up the beat of the first in its genre, plays on
// alone, and turns to the genre of the next one before that comes in. While it plays alone no song is heard, so the tempo
// can move without anything that it could drift away from.
import type { Instrument } from './dsp/kit.ts';
import type { Genre } from './genre.ts';
import { GROOVES, LEVELS, SOFT, STEPS_PER_BAR, type Swing } from './grooves.ts';
import { HPF_OFF_HZ, KILL_DB, type Hit, type Plan } from './plan.ts';

/** Only for songs in 4: the grooves in 3 would be others. */
export const BRIDGE_BEATS_PER_BAR = 4;
/** Below this tempo 4 bars are so long that 2 do. A bridge lasts 20 to 30 seconds, whatever the songs. */
const SLOW_BPM = 110;

/**
 * Bars that the band plays with a song of this tempo, and as many again in its genre alone: first with the live song, then
 * twice alone, and at last under the next one.
 */
export const barsWith = (bpm: number): 2 | 4 => (bpm < SLOW_BPM ? 2 : 4);

const STEPS_PER_BEAT = STEPS_PER_BAR / BRIDGE_BEATS_PER_BAR;
/** E1, the lowest string of a bass. The first note of every key lies in the octave above it. */
const LOWEST = { semitone: 4, hz: 41.2 };

/** What the band has to know about each of the two songs. */
export interface BridgeEnd {
  readonly genre: Genre;
  /** As it is heard. */
  readonly bpm: number;
  /** From `barsWith`. */
  readonly bars: number;
  /** First note of its key, in semitones from C. Null where nobody knows. */
  readonly root: number | null;
  readonly isTriplet: boolean;
}

/** The mix as data. The songs are never heard together. */
export function bridge(live: BridgeEnd, next: BridgeEnd): Plan {
  const [alone, turn, under, end] = turnsOf(live.bars, next.bars);
  const hits = [
    ...section(live, {
      from: 0,
      to: alone,
      root: null,
      isSolo: false,
      joinsIn: true,
      hasFill: true,
    }),
    ...section(live, {
      from: alone,
      to: turn,
      root: live.root ?? next.root,
      isSolo: true,
      hasFill: true,
    }),
    ...section(next, { from: turn, to: under, root: next.root ?? live.root, isSolo: true }),
    // Under a song whose key is a guess there is no bass.
    ...section(next, { from: under, to: end, root: next.root, isSolo: false, hasFill: true }),
    ...[crash(live, alone), crash(next, turn), crash(next, end)],
  ];
  return {
    style: 'bridge',
    beats: end,
    beatMatched: false,
    outgoing: {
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
    },
    incoming: {
      fader: [
        [0, 0, 'step'],
        [under, 0.6, 'step'],
        [end, 1, 'linear'],
      ],
      // One bass at a time: until the end it is ours.
      low: [
        [0, KILL_DB, 'step'],
        [end - 1 / 4, KILL_DB, 'step'],
        [end, 0, 'linear'],
      ],
    },
    drums: {
      aloneBeats: [alone, under],
      hits: hits.sort((a, b) => a.beat - b.beat),
      lanes: {
        fader: [
          [0, 0.8, 'step'],
          [alone / 2, 1, 'linear'],
          [alone, 1, 'step'],
          [alone, 0.92, 'step'],
          [under, 0.92, 'step'],
          [end, 0.7, 'linear'],
        ],
        hpf: [
          [0, 600, 'step'],
          [alone, 150, 'exponential'],
          [alone, HPF_OFF_HZ, 'step'],
        ],
      },
    },
  };
}

const crash = ({ genre }: BridgeEnd, beat: number): Hit => ({
  drum: 'crash',
  beat,
  gain: LEVELS.crash * GROOVES[genre].crash,
});

/** Beats at which the band is alone, turns to the next genre, meets the next song and leaves. */
export function turnsOf(
  liveBars: number,
  nextBars: number,
): readonly [number, number, number, number] {
  const [live, next] = [liveBars * BRIDGE_BEATS_PER_BAR, nextBars * BRIDGE_BEATS_PER_BAR];
  return [live, 2 * live, 2 * live + next, 2 * live + 2 * next];
}

interface Section {
  readonly from: number;
  readonly to: number;
  /** Null for no bass. */
  readonly root: number | null;
  /** No song is heard, so the groove may swing as it likes. Otherwise it follows the song. */
  readonly isSolo: boolean;
  /** One layer after the other, and none that fights the song. */
  readonly joinsIn?: boolean;
  readonly hasFill?: boolean;
}

function section({ genre, bpm, isTriplet }: BridgeEnd, part: Section): Hit[] {
  const { from, to, root, isSolo, joinsIn = false, hasFill = false } = part;
  const { homeBpm, layers, fill, bass, swing: ownSwing, ...groove } = GROOVES[genre];
  // A beat of the groove in beats of the song: a slow groove is played at half speed over a fast song.
  const pace = 2 ** Math.round(Math.log2(bpm / homeBpm));
  // Played slower, there are fewer strokes in a second, and each has to be louder.
  const level = groove.level * Math.sqrt((homeBpm * pace) / bpm);
  const swing = isTriplet ? { of: 1 / pace, to: 2 / 3 } : isSolo ? ownSwing : undefined;
  const beatOf = (step: number) => from + pace * swung(step / STEPS_PER_BEAT, swing);
  const steps = Math.round(((to - from) * STEPS_PER_BEAT) / pace);
  // A fill is the end of a bar: the last quarter of the section, and never more than a bar of the song.
  const fillFrom = hasFill ? steps - Math.min(STEPS_PER_BAR, steps / 4) : steps;

  const hits: Hit[] = [];
  const hit = (instrument: Instrument, stroke: string | undefined, beat: number) => {
    if (stroke !== 'x' && stroke !== 'o') return;
    const gain = level * LEVELS[instrument] * (stroke === 'o' ? SOFT : 1);
    hits.push({ drum: instrument, beat, gain });
  };
  const waits = new Set(layers.filter(({ joins }) => joins === 'drop').map(({ drum }) => drum));
  for (let step = 0; step < steps; step++) {
    const beat = beatOf(step);
    const [bar, sixteenth] = [Math.floor(step / STEPS_PER_BAR), step % STEPS_PER_BAR];
    if (step >= fillFrom) {
      for (const [drum, strokes] of Object.entries(fill) as [Instrument, string][])
        if (!joinsIn || !waits.has(drum as never)) hit(drum, strokes[sixteenth], beat);
      continue;
    }
    for (const { drum, bars, joins } of layers) {
      const plays = !joinsIn || (joins !== 'drop' && beat - from >= (joins * (to - from)) / 4);
      if (plays) hit(drum, bars[bar % bars.length]![sixteenth], beat);
    }
  }
  if (root === null) return hits;
  for (let bar = 0; bar * STEPS_PER_BAR < steps; bar++)
    for (const [step, length, semitones] of bass.bars[bar % bass.bars.length]!) {
      const first = bar * STEPS_PER_BAR + step;
      if (first >= steps) continue;
      const [beat, end] = [beatOf(first), beatOf(Math.min(steps, first + length))];
      const note = { hz: hzOf(root, semitones), beats: end - beat };
      hits.push({ drum: bass.instrument, beat, gain: level * LEVELS[bass.instrument], note });
    }
  return hits;
}

/** Where a beat of the groove falls once its second halves are late. */
function swung(beat: number, swing?: Swing): number {
  if (!swing) return beat;
  const { of, to } = swing;
  const whole = Math.floor(beat / of + 1e-9);
  const part = beat / of - whole;
  return of * (whole + (part < 0.5 ? part * 2 * to : to + (part - 0.5) * 2 * (1 - to)));
}

function hzOf(root: number, semitones: number): number {
  const above = (root - LOWEST.semitone + 12) % 12;
  return LOWEST.hz * 2 ** ((above + semitones) / 12);
}

/**
 * Length of each beat that the band plays alone. In the first half it speeds up or slows down, so that the next genre can
 * begin at its own tempo. If half or double that tempo is nearer, it goes there, and what changes at the turn is only how
 * the beats are counted.
 */
export function aloneBeatsS(
  [fromBpm, toBpm]: readonly [number, number],
  [moving, resting]: readonly [number, number],
): number[] {
  const nearBpm = toBpm * 2 ** Math.round(Math.log2(fromBpm / toBpm));
  return Array.from({ length: moving + resting }, (_, beat) => {
    if (beat >= moving) return 60 / toBpm;
    return 60 / (fromBpm * (nearBpm / fromBpm) ** ((beat + 0.5) / moving));
  });
}
