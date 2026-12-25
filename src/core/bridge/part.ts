// The four parts of a bridge, and the stretches of time in them.
import type { Instrument } from '../dsp/kit.ts';
import type { Genre } from '../genre.ts';
import type { Tonic } from '../key.ts';
import type { Move } from '../pads.ts';
import type { BridgeEnd, Choice, Side } from '../routine.ts';

/** Only for songs in 4: the pads in 3 would be others. */
export const BRIDGE_BEATS_PER_BAR = 4;

/** Beats of the plan. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

type PartName = 'A' | 'B' | 'C' | 'D';

/** A stretch that is turned to one loudness: half of a part, or the last beats before a line, its window. */
export interface Slot extends Span {
  readonly name: `${PartName}${1 | 2}` | `${PartName} window`;
  /** Length of a beat of whoever leads. */
  readonly beatS: number;
  /** How loud the band should be. */
  readonly lufs: number;
}

export interface Part extends Span {
  /** A over the live song, B alone in its genre, C alone in the next one, D under the next song. */
  readonly name: PartName;
  /** In whose genre and tempo the band plays. Pads of the other genre are guests. */
  readonly side: Side;
  readonly host: BridgeEnd;
  /** Null where nobody plays a note. */
  readonly key: Tonic | null;
  /** No song is heard, so the band may swing as its genre does. Otherwise it follows the song. */
  readonly isAlone: boolean;
  /** Without the window. */
  readonly halves: readonly [Slot, Slot];
  /** What happens in the last beats before the line. */
  readonly ending: { readonly slot: Slot; readonly move: Move } | null;
}

/** One stroke of the band, before anybody has thought about how loud its slot is and whose hand it is. */
export interface Stroke {
  /** Null for what marks a line, and belongs to no stretch. */
  readonly slot: Slot | null;
  readonly drum: Instrument;
  readonly kit: Genre;
  readonly beat: number;
  /** How hard it is played, against a full stroke. */
  readonly gain: number;
  readonly isSoft?: true;
  /** Counted as in MIDI. */
  readonly note?: { readonly midi: number; readonly beats: number };
}

/** Beats at which the band is alone, turns to the next genre, meets the next song and leaves. */
export function turnsOf(
  liveBars: number,
  nextBars: number,
): readonly [number, number, number, number] {
  const [live, next] = [liveBars * BRIDGE_BEATS_PER_BAR, nextBars * BRIDGE_BEATS_PER_BAR];
  return [live, 2 * live, 2 * live + next, 2 * live + 2 * next];
}

export function partsOf(
  live: BridgeEnd,
  next: BridgeEnd,
  { routine, turn: turning, landing }: Choice,
): readonly Part[] {
  const [alone, turn, under, end] = turnsOf(live.bars, next.bars);
  const [ofLive, ofNext] = [
    // Halfway to the next song, so that what follows the last beat of the band is never a step down.
    { side: 'a', host: live, lufs: (live.lufs + next.lufs) / 2 },
    { side: 'b', host: next, lufs: next.lufs },
  ] as const;
  // In a hush nobody plays a fill, and the band slips in.
  const joining = routine === 'hush' ? null : 'fill';
  return [
    part({ ...ofLive, name: 'A', from: 0, to: alone, key: null, move: joining }),
    part({ ...ofLive, name: 'B', from: alone, to: turn, key: live.key ?? next.key, move: turning }),
    part({ ...ofNext, name: 'C', from: turn, to: under, key: next.key ?? live.key, move: null }),
    // Under a song whose key is a guess there is no bass.
    part({ ...ofNext, name: 'D', from: under, to: end, key: next.key, move: landing }),
  ];
}

type Outline = Pick<Part, 'name' | 'side' | 'host' | 'key' | 'from' | 'to'> & {
  readonly move: Move | null;
  readonly lufs: number;
};

function part({ move, lufs, ...outline }: Outline): Part {
  const { name, from, to, host } = outline;
  const all = { beatS: 60 / host.bpm, lufs };
  const middle = (from + to) / 2;
  // A bar, or half of one where the parts are only two bars long.
  const windowFrom = to - host.bars;
  return {
    ...outline,
    isAlone: name === 'B' || name === 'C',
    halves: [
      { name: `${name}1`, from, to: middle, ...all },
      { name: `${name}2`, from: middle, to: move ? windowFrom : to, ...all },
    ],
    ending: move && { slot: { name: `${name} window`, from: windowFrom, to, ...all }, move },
  };
}
