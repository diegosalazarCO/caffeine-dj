// Goes through the pads of a whole bridge: every stroke of it, and which pads are lit.
import type { Drum } from '../dsp/kit.ts';
import { dbToGain } from '../lib/decibels.ts';
import { TARGET_LUFS } from '../loudness.ts';
import { PADS, type Move } from '../pads.ts';
import type { LitPad } from '../plan.ts';
import type { BridgeEnd, Choice } from '../routine.ts';
import { carryPulse, playEnding } from './moves.ts';
import { partsOf, turnsOf, type Stroke } from './part.ts';
import { HUSHED, Player, type Sheet } from './player.ts';

/** A cymbal that swells leads to the drop, and may not be louder than that. */
const SWELL = 0.7;
/** After these the turn has nothing of its own that leads into it. */
const NEEDS_SWELL: readonly Move[] = ['roll', 'break', 'swell'];

export interface Performance {
  readonly strokes: readonly Stroke[];
  readonly lit: readonly LitPad[];
}

export function perform(live: BridgeEnd, next: BridgeEnd, choice: Choice): Performance {
  const sheet: Sheet = { strokes: [], lit: [], last: null };
  const players = partsOf(live, next, choice).map(
    (part) => new Player(part, { a: live, b: next }, choice, sheet),
  );
  for (const player of players) {
    player.playHalf(0);
    player.playHalf(1);
    playEnding(player);
  }
  if (choice.turn === 'pulse') carryPulse(players[2]!);
  const strokes = [...sheet.strokes, ...cymbals(live, next, choice)];
  return { strokes: withoutDoubles(strokes), lit: sheet.lit };
}

/** The lines: a crash where the band is alone, on the turn and on T1, and cymbals that swell up to the last two. */
function cymbals(live: BridgeEnd, next: BridgeEnd, { routine, turn }: Choice): readonly Stroke[] {
  const [alone, turning, , end] = turnsOf(live.bars, next.bars);
  // Never `isSoft`: a kit has no other recording of them. They are in no slot, so nobody else turns them to the loudness of the
  // songs.
  const cymbal = (drum: Drum, { genre }: BridgeEnd, beat: number, gain: number): Stroke => {
    const lufs = beat === alone ? (live.lufs + next.lufs) / 2 : next.lufs;
    return { slot: null, kit: genre, drum, beat, gain: gain * dbToGain(lufs - TARGET_LUFS) };
  };
  const crash = (of: BridgeEnd, beat: number) =>
    cymbal('crash', of, beat, PADS[of.genre].crash * (routine === 'hush' ? HUSHED : 1));
  const swell = (of: BridgeEnd, beat: number) =>
    cymbal('swell', of, beat, routine === 'hush' ? HUSHED : SWELL);
  return [
    ...[crash(live, alone), crash(next, turning), crash(next, end)],
    ...(NEEDS_SWELL.includes(turn) ? [swell(live, turning)] : []),
    swell(next, end),
  ];
}

/**
 * No drum and no key is struck twice at once: where two pads ask for it, the louder stroke stays, and a note as long as the
 * longer one. Two of the same recording, a few milliseconds apart, would cancel each other or add up.
 */
export function withoutDoubles(strokes: readonly Stroke[]): readonly Stroke[] {
  const placeOf = ({ kit, drum, beat, note }: Stroke) =>
    [drum, beat.toFixed(5), ...(note ? [kit, note.midi] : [])].join(' ');
  const [loudest, longest] = [new Map<string, Stroke>(), new Map<string, number>()];
  for (const stroke of strokes) {
    const place = placeOf(stroke);
    if (stroke.gain > (loudest.get(place)?.gain ?? 0)) loudest.set(place, stroke);
    longest.set(place, Math.max(stroke.note?.beats ?? 0, longest.get(place) ?? 0));
  }
  return strokes.flatMap((stroke) => {
    const [place, { note }] = [placeOf(stroke), stroke];
    if (loudest.get(place) !== stroke) return [];
    return note ? { ...stroke, note: { ...note, beats: longest.get(place)! } } : stroke;
  });
}
