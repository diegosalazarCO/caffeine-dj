// The hands of the band: how hard they lean on the beat, which recording a stroke takes, and how far it is off the beat.
import type { Instrument } from '../dsp/kit.ts';
import type { Genre } from '../genre.ts';
import { midiToHz } from '../lib/pitch.ts';
import type { Hit } from '../plan.ts';
import type { Stroke } from './part.ts';

/** What keeps the time leans on the beat, and is lighter on its half and lightest between. */
const TIMEKEEPERS: ReadonlySet<Instrument> = new Set<Instrument>([
  ...(['hat', 'openHat', 'rockHat', 'pedalHat', 'ride', 'shaker'] as const),
]);
const LEAN = { beat: 1, half: 0.9, between: 0.84 };

/** Only full strokes. The soft ones lie between them anyway. */
export function leaning(stroke: Stroke): Stroke {
  const { drum, beat, gain, isSoft } = stroke;
  if (isSoft || !TIMEKEEPERS.has(drum)) return stroke;
  const isNear = (place: number, reach: number) =>
    Math.abs(beat - place - Math.round(beat - place)) < reach;
  const lean = isNear(0, 0.01) ? LEAN.beat : isNear(1 / 2, 0.05) ? LEAN.half : LEAN.between;
  return { ...stroke, gain: gain * lean };
}

/** How late an instrument is on average, and how far it strays, in milliseconds. */
type Looseness = Partial<Readonly<Record<Instrument, readonly [lateMs: number, jitterMs: number]>>>;

/** The owner has heard these of the drums. The clips had them in the recordings, and what is missing here is exact. */
const PEOPLE: Looseness = {
  ...{ rockKick: [0, 2.5], rockSnare: [2, 3], rockHat: [0, 4], highTom: [0, 4], lowTom: [0, 4] },
  ...{ softKick: [0, 5], ride: [0, 5], pedalHat: [0, 4], brush: [4, 7], rim: [0, 4] },
  ...{ scrape: [0, 6], tick: [0, 6], cowbell: [0, 5], tambora: [0, 4] },
  ...{ highConga: [0, 5], lowConga: [0, 6], shaker: [0, 3], crash: [0, 2] },
  ...{ hat: [0, 2], openHat: [0, 2], clap: [0, 2], tightSnare: [0, 1.5] },
  ...{ chug: [0, 4], strum: [0, 4], twang: [0, 4], keys: [0, 4], stab: [0, 4], pluck: [0, 4] },
  ...{
    bell: [0, 4],
    mallet: [0, 4],
    horn: [0, 4],
    reed: [0, 4],
    clave: [0, 4],
    tambourine: [0, 4],
  },
};
/** By genre, because the same drum is played by another hand: the snare of hip hop drags. Drum and bass is all machines. */
const LOOSENESS: Readonly<Record<Genre, Looseness>> = {
  ...{ rock: PEOPLE, jazz: PEOPLE, urban: PEOPLE, cumbia: PEOPLE, house: PEOPLE },
  hipHop: { ...PEOPLE, rockSnare: [11, 3], deepKick: [0, 4], hat: [0, 6] },
  drumAndBass: {},
};
/** Of the jitter, one hand in three strays by more than this share of it. Nobody strays further than so many times that. */
const USUAL = 0.6;
const FURTHEST = 2.2;

/** The first recording is one of so many. The next is so many further on, which is never the same with 2 to 10 of them. */
const FIRST_TAKES = 10;
const STRIDES = [1, 11, 13, 17] as const;

/** Gives each stroke its recording and its moment. They have to come in order of time, the last one on the line `end`. */
export function played(strokes: readonly Stroke[], end: number, random: () => number): Hit[] {
  const below = (count: number) => Math.floor(random() * count);
  const takes = new Map<string, number>();
  return strokes.map(({ slot: _, note, ...stroke }) => {
    const { kit, drum, beat, isSoft } = stroke;
    const recordings = [kit, drum, isSoft].join();
    const last = takes.get(recordings);
    const take = last === undefined ? below(FIRST_TAKES) : last + STRIDES[below(STRIDES.length)]!;
    takes.set(recordings, take);

    const [lateMs, jitterMs] = LOOSENESS[kit][drum] ?? [0, 0];
    const strays = Math.max(-FURTHEST, Math.min(FURTHEST, normal(random)));
    const offS = (lateMs + strays * jitterMs * USUAL) / 1000;
    // Nothing is heard before the bridge, and its last crash is on the line.
    const lateS = beat >= end ? 0 : beat <= 0 ? Math.max(0, offS) : offS;
    return {
      ...{ ...stroke, take },
      ...(lateS && { lateS }),
      ...(note && { note: { hz: midiToHz(note.midi), beats: note.beats } }),
    };
  });
}

/** A random number around 0. One in three is further away than 1. */
function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}
