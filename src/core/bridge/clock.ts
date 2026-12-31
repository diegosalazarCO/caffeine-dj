// When the signs of a pattern are played: at the speed of their genre, and with the swing of whoever leads.
import type { Genre } from '../genre.ts';
import { PADS, STEPS_PER_BAR, type Bars, type Swing } from '../pads.ts';
import { octaveBetween } from '../routine.ts';
import { BRIDGE_BEATS_PER_BAR, type Part, type Span } from './part.ts';

/** Two moments that are nearer than this, in beats, are the same one. */
export const SAME = 1e-9;

/** One sign of a pattern, but neither a rest nor the `-` that hold the sign before them. */
interface Sign {
  readonly sign: string;
  /** Counted from where the pattern began. */
  readonly bar: number;
  readonly beat: number;
  /** Until when it is held. */
  readonly until: number;
}

/** How many times slower than at home a genre is played at this tempo: a slow groove at half speed over a fast song. */
export const paceOf = (genre: Genre, bpm: number): number =>
  octaveBetween(PADS[genre].homeBpm, bpm);

/** The time in one part of a bridge. */
export class Clock {
  private readonly bpm: number;
  private readonly start: number;
  private readonly swing: Swing | undefined;

  constructor(part: Part) {
    this.bpm = part.host.bpm;
    this.start = part.from;
    this.swing = swingOf(part);
  }

  /** Length of a bar of its patterns, in beats of the plan. */
  barBeats(genre: Genre): number {
    return paceOf(genre, this.bpm) * BRIDGE_BEATS_PER_BAR;
  }

  /** What a pattern has in a span. Its first bar began at `origin`. */
  signsIn(genre: Genre, bars: Bars, { from, to }: Span, origin = this.start): readonly Sign[] {
    const stepBeats = this.barBeats(genre) / STEPS_PER_BAR;
    const beatOf = (step: number) => origin + step * stepBeats;
    const signs: Sign[] = [];
    for (
      let step = Math.ceil((from - origin) / stepBeats - SAME);
      beatOf(step) < to - SAME;
      step++
    ) {
      const [bar, at] = [Math.floor(step / STEPS_PER_BAR), step % STEPS_PER_BAR];
      // Read letter by letter: most steps are rests, and this is asked for every pattern of every bridge that is tried.
      const row = bars[bar % bars.length] ?? '';
      const sign = row[at];
      // A sign that nobody wrote would be played as a full hit or as a note without a pitch.
      if (sign === undefined)
        throw new Error(
          `A bar of a pattern has ${row.length} signs and not ${STEPS_PER_BAR}: "${row}"`,
        );
      if (sign === '.' || sign === '-') continue;
      let held = 0;
      while (row[at + 1 + held] === '-') held++;
      const until = Math.min(to, this.swung(beatOf(step + 1 + held)));
      signs.push({ sign, bar, beat: this.swung(beatOf(step)), until });
    }
    return signs;
  }

  /** Who of so many players has the turn, and when. Each has it for so many beats, from `origin` on. */
  turnsIn({ from, to }: Span, players: number, beats: number, origin = this.start) {
    if (players < 2) return Array.from({ length: players }, () => ({ turn: 0, from, to }));
    const turns: (Span & { readonly turn: number })[] = [];
    for (let bar = Math.floor((from - origin) / beats); origin + bar * beats < to; bar++) {
      const start = origin + bar * beats;
      turns.push({
        ...{ turn: bar % players, from: Math.max(from, start), to: Math.min(to, start + beats) },
      });
    }
    return turns;
  }

  /** Where a beat falls once the second halves are late. */
  swung(beat: number): number {
    if (!this.swing) return beat;
    const { of, to } = this.swing;
    const units = (beat - this.start) / of;
    const whole = Math.floor(units + SAME);
    const share = units - whole;
    const late = share < 0.5 ? share * 2 * to : to + (share - 0.5) * 2 * (1 - to);
    return this.start + of * (whole + late);
  }
}

/** Guests swing with whoever leads. A song in thirds is always followed. Only alone may the band swing as its genre does. */
function swingOf({ host, isAlone }: Part): Swing | undefined {
  if (host.isTriplet) return { of: 1, to: 2 / 3 };
  const { swing } = PADS[host.genre];
  return isAlone && swing
    ? { of: swing.of * paceOf(host.genre, host.bpm), to: swing.to }
    : undefined;
}
