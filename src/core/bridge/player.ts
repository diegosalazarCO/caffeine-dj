// Lights the pads of one part of a bridge, and turns them into strokes.
import type { Drum, Instrument, Melodic } from '../dsp/kit.ts';
import type { Genre } from '../genre.ts';
import {
  chordIn,
  CHORDS,
  fiveOf,
  HAND,
  homeChord,
  modeOf,
  noteFrom,
  octaveFor,
  semitonesOf,
  voiced,
  type Chord,
} from '../harmony.ts';
import type { Tonic } from '../key.ts';
import { SOFT } from '../levels.ts';
import { pitchClass } from '../lib/pitch.ts';
import { KICKS, PADS, type Bars, type DrumPad, type Pack } from '../pads.ts';
import type { Column, LitPad } from '../plan.ts';
import {
  octaveBetween,
  SCORES,
  type BridgeEnd,
  type Choice,
  type Pad,
  type Score,
  type Side,
} from '../routine.ts';
import { Clock, SAME } from './clock.ts';
import { BRIDGE_BEATS_PER_BAR, type Part, type Slot, type Span, type Stroke } from './part.ts';

/** A stroke with less than this is played with a soft hand, and not only turned down. */
const SOFT_BELOW = 0.45;
/** E1, the lowest string of a bass, and the lowest of a guitar. Roots lie in the octave from there up. */
const BASS_LOW = 28;
const GUITAR_LOW = 40;
/** So far below its lowest string a bass may go on its way to the next chord. */
const BASS_REACH = 2;
/** Of the pads that are lit in `fill`. */
const PICKUP_ROW = 3;
const FIFTH = 7;
const OCTAVE = 12;
/** Their recordings hold a whole power chord. */
export const GUITARS: ReadonlySet<Instrument> = new Set<Melodic>(['chug', 'strum']);

/** In a hush the cymbals are only a hint, and the drums have a soft hand. */
export const HUSHED = 0.4;

/** What the band has played so far, from one part to the next. */
export interface Sheet {
  readonly strokes: Stroke[];
  readonly lit: LitPad[];
  /** The last chord and who played it, so that the hand moves as little as possible to the next one. */
  last: { readonly notes: readonly number[]; readonly hand: readonly [number, number] } | null;
}

/** Who plays a note, and from which beat to which. */
interface Held extends Pick<Stroke, 'slot' | 'kit' | 'beat'> {
  readonly until: number;
}

export class Player {
  readonly part: Part;
  /** What it has to play with, from the genre that leads. */
  readonly pack: Pack;
  readonly clock: Clock;
  /** Both songs. */
  readonly ends: Readonly<Record<Side, BridgeEnd>>;
  /** Two of the eight slots of the routine are in this part. */
  private readonly score: Score;
  private readonly firstSlot: number;
  private readonly choice: Choice;
  private readonly sheet: Sheet;
  /** One for each bar. */
  private readonly chords: readonly Chord[];

  constructor(part: Part, ends: Readonly<Record<Side, BridgeEnd>>, choice: Choice, sheet: Sheet) {
    this.part = part;
    this.pack = PADS[part.host.genre];
    this.score = SCORES[choice.routine];
    this.firstSlot = 2 * 'ABCD'.indexOf(part.name);
    this.ends = ends;
    this.choice = choice;
    this.sheet = sheet;
    this.clock = new Clock(part);
    this.chords = part.key ? this.chordsIn(part.key) : [];
  }

  /** Plays all columns in one half, up to the window. */
  playHalf(half: 0 | 1) {
    const slot = this.part.halves[half];
    const { drums, hats, bass, chords, lead, perc } = this.at(half);
    if (drums) this.drums('drums', drums, slot);
    if (hats) this.drums('hats', hats, slot);
    this.perc(perc, slot);
    if (bass) this.bass(bass, slot);
    this.lead(half, slot);
    if (chords) this.comp(lead[0] ? this.besideTune(chords, lead[0]) : chords, slot);
  }

  /** What the routine has in each column in one half of this part. */
  at(half: 0 | 1) {
    const { drums, hats, bass, chords, lead, perc } = this.score;
    const slot = this.firstSlot + half;
    // A song that has already faded leaves room for all of the drums at once, as they play when it has gone.
    const isLate = this.part.name === 'A' && this.part.host.fades;
    const drumSlot = isLate ? this.firstSlot + 2 : slot;
    return {
      ...{ drums: drums[drumSlot]!, hats: hats[drumSlot]!, perc: perc[drumSlot]! },
      ...{ bass: bass[slot]!, chords: chords[slot]!, lead: lead[slot]! },
    };
  }

  /** The next genre counts twice as fast, rather than half as fast. */
  get isSpeedingUp(): boolean {
    return octaveBetween(this.ends.a.bpm, this.ends.b.bpm) > 1;
  }

  /** The most that a span may last, because the band may slow down towards the next song. */
  secondsOf({ from, to }: Span): number {
    const { a, b } = this.ends;
    const slowest = Math.min(a.bpm, b.bpm / octaveBetween(a.bpm, b.bpm));
    return ((to - from) * 60) / slowest;
  }

  genreOf(side: Side): Genre {
    return this.ends[side].genre;
  }

  light(column: Column, side: Side, row: number, { from, to }: Span) {
    this.sheet.lit.push({ column, genre: this.genreOf(side), row, from, to });
  }

  /** One stroke of a drum. `strength` is 1 for a full one. */
  hit(slot: Slot, kit: Genre, drum: Drum, beat: number, strength: number) {
    this.sheet.strokes.push({
      ...{ slot, kit, drum, beat, gain: strength },
      ...(strength < SOFT_BELOW && { isSoft: true }),
    });
  }

  /** A pad of the drums, the hats or the percussion. Over the live song nobody plays a kick, because that song has its own. */
  drums(column: 'drums' | 'hats' | 'perc', pad: Pad, slot: Slot, span: Span = slot) {
    const genre = this.genreOf(pad.side);
    const row = column === 'hats' && this.losesSwing(genre) ? 1 : pad.row;
    this.light(column, pad.side, row, span);
    const strength = column === 'drums' && this.choice.routine === 'hush' ? HUSHED : 1;
    this.pattern(genre, PADS[genre][column][row - 1]!, slot, span, { strength });
  }

  /** The fill of the genre, or its pickup, so that it ends on the line. A short window hears the end of it. */
  fill(which: 'fill' | 'pickup', slot: Slot) {
    const { side, host } = this.part;
    this.light('fill', side, which === 'fill' ? 1 : PICKUP_ROW, slot);
    const barBeats = this.clock.barBeats(host.genre);
    const origin = slot.to - barBeats * Math.ceil((slot.to - slot.from) / barBeats);
    const fill = Object.entries(this.pack[which]).map(([drum, bar]) => [drum, [bar]]);
    this.pattern(host.genre, Object.fromEntries(fill), slot, slot, { origin });
  }

  /**
   * The percussion, bar by bar where two players take turns. No instrument may be in two columns, so a player whose row has
   * one that is `taken` moves on to the next row, and rests if all have.
   */
  perc(sides: readonly Side[], slot: Slot, taken: ReadonlySet<string> = this.drumsIn(slot)) {
    // Whoever begins alone over the live song would not be noticed with a stroke or two in a bar, and goes on with that row when
    // the others join.
    const { drums, hats } = this.at(0);
    const least = this.part.name === 'A' && !drums && !hats ? 4 : 0;
    const rows = sides.map((side) => {
      const pads = PADS[this.genreOf(side)].perc;
      const isFree = (row: number) => {
        const pad = pads[row - 1]!;
        return !Object.keys(pad).some((drum) => taken.has(drum)) && strokesIn(pad) >= least;
      };
      const drawn = this.choice.perc[side];
      return [0, 1, 2].map((step) => ((drawn + step) % 3) + 1).find(isFree);
    });
    for (const { turn, ...span } of this.clock.turnsIn(slot, sides.length, BRIDGE_BEATS_PER_BAR)) {
      const row = rows[turn];
      if (row) this.drums('perc', { side: sides[turn]!, row }, slot, span);
    }
  }

  /** Roots, fifths, octaves, and steps that lead to the next chord. */
  bass({ side, row }: Pad, slot: Slot) {
    const { key } = this.part;
    if (!key) return;
    const genre = this.genreOf(side);
    const { on, rows } = PADS[genre].bass;
    this.light('bass', side, row, slot);
    for (const { sign, beat, until } of this.clock.signsIn(genre, rows[row - 1]!, slot))
      this.note({ slot, kit: genre, beat, until }, on, this.bassNote(sign, key, beat, until));
  }

  /** The lowest root of the chord at this beat. */
  bassRootAt(beat: number): number {
    return noteFrom(BASS_LOW, this.chordAt(beat).root);
  }

  /** The chords of a pad. */
  comp({ side, row }: Pad, slot: Slot) {
    if (!this.part.key) return;
    const genre = this.genreOf(side);
    const { on, bars } = PADS[genre].chords[row - 1]!;
    this.light('chords', side, row, slot);
    for (const { sign, beat, until } of this.clock.signsIn(genre, bars, slot)) {
      const isEarly = sign === '>';
      // After the last bar no other chord comes.
      if (isEarly && until > this.part.to - SAME) continue;
      // The one that is due where this bar of the pattern ends. At half speed that is only the middle of a bar.
      const chord = this.chordAt(isEarly ? until : beat);
      this.chord({ slot, kit: genre, beat, until }, on, chord, sign === 'o' ? 0.5 : 1);
    }
  }

  /** Guitars play its power chord, all others the inversion that is nearest to the last chord. */
  chord(held: Held, on: Melodic, { root, tones }: Chord, strength = 1) {
    if (GUITARS.has(on)) return this.note(held, on, noteFrom(GUITAR_LOW, root), strength);
    const { hand = HAND } = PADS[held.kit];
    const { last } = this.sheet;
    // One that plays elsewhere on the keys begins in the middle, and not as near as it can to the other.
    const notes = voiced(tones, last?.hand === hand ? last.notes : null, hand);
    this.sheet.last = { notes, hand };
    for (const midi of notes) this.note(held, on, midi, strength / Math.sqrt(notes.length));
  }

  chordAt(beat: number): Chord {
    return this.chords[this.barAt(beat)]!;
  }

  /** Bar of this part. */
  private barAt(beat: number): number {
    const bar = Math.floor((beat - this.part.from) / BRIDGE_BEATS_PER_BAR + 1e-6);
    return Math.min(this.part.host.bars - 1, bar);
  }

  /** The tune that belongs to one half. A tune that began in the half before goes on, and does not start again. */
  lead(half: 0 | 1, slot: Slot) {
    const { key } = this.part;
    const players = this.at(half).lead;
    const [owner] = players;
    if (!key || !owner) return;
    const [genre, hook] = [this.genreOf(owner), this.choice.hook[owner]];
    const bars = PADS[genre].lead.hooks[hook]!;
    const heights = [...bars.join('').matchAll(/\d/g)].map(([sign]) => semitonesOf(+sign, key));

    const barBeats = this.clock.barBeats(genre);
    const { from, to } = this.tuneIn(half);
    // The first bar asks and the second one comes home. Where there is room for one only, a question would stay open.
    const first = to - from <= barBeats + SAME ? 1 : 0;
    const origin = from - first * barBeats;
    const turns = this.clock.turnsIn(slot, players.length, barBeats, from);
    for (const { turn, ...span } of turns) this.light('lead', players[turn]!, hook + 1, span);
    // A note that has begun is held into the window as well.
    const signs = this.clock.signsIn(genre, bars, { ...slot, to }, origin);
    for (const { sign, bar, beat, until } of signs) {
      if (beat > slot.to - SAME) break;
      const kit = this.genreOf(players[(bar - first) % players.length]!);
      const { on, range } = PADS[kit].lead;
      const midi = octaveFor(heights, key, range) + semitonesOf(+sign, key);
      this.note({ slot, kit, beat, until }, on, midi);
    }
  }

  /** From where to where the tune plays that is heard in one half. */
  private tuneIn(half: 0 | 1): Span {
    const { from, to, halves } = this.part;
    const isInBoth = this.at(0).lead[0] === this.at(1).lead[0];
    return {
      from: isInBoth ? from : halves[half].from,
      to: isInBoth || half === 1 ? to : halves[0].to,
    };
  }

  /** For everything with a pitch. */
  note({ slot, kit, beat, until }: Held, drum: Instrument, midi: number, strength = 1) {
    const note = { midi, beats: until - beat };
    this.sheet.strokes.push({ slot, kit, drum, beat, gain: strength, note });
  }

  private bassNote(sign: string, key: Tonic, beat: number, until: number): number {
    const root = this.bassRootAt(beat);
    const five = fiveOf(key);
    const isInKey = (note: number) => five.has(pitchClass(note));
    if (sign === '8') return root + OCTAVE;
    if (sign === '5') return root + (isInKey(root + FIFTH) ? FIFTH : OCTAVE);
    if (sign === 'R') return root;
    const goal = this.bassRootAt(until);
    const near = [2, -2, 3, -3].map((step) => goal + step);
    return near.find((note) => isInKey(note) && note >= BASS_LOW - BASS_REACH) ?? root;
  }

  /** Where a guitar plays, its own progressions are used: only they promise a fifth over every root. */
  private chordsIn(key: Tonic): readonly Chord[] {
    const { name, side, host } = this.part;
    if (name === 'D') return Array(host.bars).fill(chordIn(key, homeChord(key)));
    const hasGuitar = ([0, 1] as const).some((half) => {
      const { chords } = this.at(half);
      return chords && this.genreOf(chords.side) === 'rock';
    });
    const { progressions } = PADS[hasGuitar ? 'rock' : host.genre];
    const mode = modeOf(key);
    const chords: Readonly<Record<string, Chord>> = CHORDS[mode];
    const names: readonly string[] = progressions[mode][this.choice.progression[side]]!;
    // Two bars hear the first chord and the third.
    const every = names.length / host.bars;
    return names.filter((_, i) => i % every === 0).map((each) => chordIn(key, chords[each]!));
  }

  /** Strokes that fall on those of the tune hide it. Then the row that shares fewest with it is better. */
  private besideTune({ side, row }: Pad, owner: Side): Pad {
    const pads = PADS[this.genreOf(side)].chords;
    const hook = PADS[this.genreOf(owner)].lead.hooks[this.choice.hook[owner]]!;
    const shared = [1, 2, 3].map((each) => sharedStrokes(hook, pads[each - 1]!.bars));
    // A held chord may always stay.
    if (row === 3 || shared[row - 1]! <= 1 / 3) return { side, row };
    return { side, row: shared.indexOf(Math.min(...shared)) + 1 };
  }

  /** The instruments of the drums and hats that play in these beats. */
  private drumsIn({ from, to }: Span): ReadonlySet<string> {
    const pads = this.sheet.lit.flatMap(({ column, genre, row, ...lit }) => {
      const isDrums = column === 'drums' || column === 'hats';
      const isNow = lit.from < to - SAME && lit.to > from + SAME;
      return isDrums && isNow ? [PADS[genre][column][row - 1]!] : [];
    });
    return new Set(pads.flatMap((pad) => Object.keys(pad)));
  }

  private pattern(
    genre: Genre,
    pad: DrumPad,
    slot: Slot,
    span: Span,
    { origin, strength = 1 }: { origin?: number; strength?: number },
  ) {
    for (const [drum, bars] of Object.entries(pad) as [Drum, Bars][]) {
      const isKick = KICKS.has(drum);
      if (isKick && this.isWithoutKick(slot)) continue;
      // A kick keeps its weight, however softly the rest is played.
      const full = isKick ? 1 : strength;
      for (const { sign, beat } of this.clock.signsIn(genre, bars, span, origin))
        this.hit(slot, genre, drum, beat, full * (sign === 'o' ? SOFT : 1));
    }
  }

  /** A ride that swings by whole beats would play straight along with a straight song, like another drummer. */
  private losesSwing(genre: Genre): boolean {
    const { isAlone, host } = this.part;
    return !isAlone && !host.isTriplet && PADS[genre].swing?.of === 1;
  }

  private isWithoutKick(slot: Slot): boolean {
    return this.part.name === 'A' || slot === this.part.ending?.slot;
  }
}

/** In the first bar. */
const strokesIn = (pad: DrumPad): number =>
  Object.values(pad).reduce((sum, [bar]) => sum + bar!.replaceAll('.', '').length, 0);

/** The share of the notes of a tune on which a chord is struck as well. */
export function sharedStrokes(hook: Bars, chords: Bars): number {
  const isStruck = (sign: string) => sign !== '.' && sign !== '-';
  const notes = hook.flatMap((bar, i) =>
    [...bar].flatMap((sign, step) => (isStruck(sign) ? [chords[i % chords.length]![step]!] : [])),
  );
  return notes.filter(isStruck).length / notes.length;
}
