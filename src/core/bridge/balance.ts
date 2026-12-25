// Turns every slot of a bridge to one loudness before anything sounds, so that it does not matter how many pads are lit.
import { madeAtHz } from '../dsp/kit.ts';
import { ENERGY, LEVELS } from '../levels.ts';
import { dbToGain, dbToPower, powerToDb } from '../lib/decibels.ts';
import { midiToHz } from '../lib/pitch.ts';
import { KICKS } from '../pads.ts';
import type { Slot, Stroke } from './part.ts';

/** All of C is the peak of the bridge: its first bar is what everything before the turn leads to. */
const PEAK_LU = 0.5;
/** Nothing is turned further than this, and a window not so far up: it may be a little quieter before the drop. */
const MOST_DB = 6;
const MOST_IN_WINDOW_DB = 4;
/** While the same drums play on, nobody turns them further than this from one half to the next. */
const STEADY_DB = 1.5;
/** So far under its loudness may a break stay when nobody turns it up, or it would be a hole. */
const BREAK_LU = 4;
/** What a loudness meter adds to the power that it hears. */
const METER_DB = -0.691;

type SlotName = Slot['name'];

/** The same strokes with the gains at which they sound. */
export function balanced(strokes: readonly Stroke[]): readonly Stroke[] {
  const turnedDb = turnsOfSlots(strokes);
  return strokes.map((stroke) => {
    const { slot, drum, gain } = stroke;
    const slotDb = slot ? turnedDb.get(slot.name)! : 0;
    return { ...stroke, gain: gain * LEVELS[drum] * dbToGain(slotDb) };
  });
}

/** By how many dB each slot is turned. */
export function turnsOfSlots(strokes: readonly Stroke[]): ReadonlyMap<SlotName, number> {
  const slots = new Map<Slot, Stroke[]>();
  for (const stroke of strokes)
    if (stroke.slot) slots.set(stroke.slot, [...(slots.get(stroke.slot) ?? []), stroke]);

  const [missingDb, turnedDb] = [new Map<SlotName, number>(), new Map<SlotName, number>()];
  const withKick = new Set<SlotName>();
  for (const [slot, played] of slots) {
    const { name } = slot;
    const missing = slot.lufs + (name.startsWith('C') ? PEAK_LU : 0) - loudnessOf(slot, played);
    const mostDb = name.endsWith('window') ? MOST_IN_WINDOW_DB : MOST_DB;
    missingDb.set(name, missing);
    turnedDb.set(name, within(missing, -MOST_DB, mostDb));
    if (played.some(({ drum }) => KICKS.has(drum))) withKick.add(name);
  }

  const dbOf = (name: SlotName) => turnedDb.get(name)!;
  for (const part of ['B', 'C', 'D'] as const) {
    const [first, second] = [`${part}1`, `${part}2`] as const;
    if (withKick.has(first) && withKick.has(second))
      turnedDb.set(second, within(dbOf(second), dbOf(first) - STEADY_DB, dbOf(first) + STEADY_DB));
  }
  // Nobody turns up what is left once kick and bass have gone, or the drop would be no louder than the break before it.
  const noFurtherUp = (name: SlotName, than: SlotName) => {
    if (!turnedDb.has(name) || !turnedDb.has(than)) return;
    const highest = Math.max(dbOf(than), missingDb.get(name)! - BREAK_LU);
    turnedDb.set(name, Math.min(dbOf(name), highest));
  };
  if (withKick.has('B1')) noFurtherUp('B2', 'B1');
  noFurtherUp('B window', 'B2');
  noFurtherUp('D window', 'D2');
  // The band may not jump when the live song leaves.
  for (const name of ['A1', 'A2', 'A window'] as const) turnedDb.set(name, dbOf('B1'));
  return turnedDb;
}

/** What a loudness meter would show for a slot, in LUFS, with every instrument at its own level. */
function loudnessOf({ from, to, beatS }: Slot, strokes: readonly Stroke[]): number {
  const energy = strokes.reduce((sum, stroke) => sum + energyOf(stroke, beatS), 0);
  return METER_DB + powerToDb(energy / ((to - from) * beatS));
}

function energyOf({ drum, gain, note }: Stroke, beatS: number): number {
  const [db, halfS] = ENERGY[drum];
  const whole = (gain * LEVELS[drum]) ** 2 * dbToPower(db);
  if (!note) return whole;
  // A higher note is the same sound played faster, so it is over sooner. And it may be cut off before that.
  const rate = midiToHz(note.midi) / madeAtHz(drum)!;
  return (whole * (1 - 2 ** ((-note.beats * beatS * rate) / halfS))) / rate;
}

const within = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
