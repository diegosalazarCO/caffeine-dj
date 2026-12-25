// What the band does in the last beats before a line. Kick and bass leave, except in a hush, and what comes back on the line
// is the drop.
import type { Drum } from '../dsp/kit.ts';
import { pivotOf } from '../harmony.ts';
import { isSame } from '../lib/same.ts';
import { PADS, type Move } from '../pads.ts';
import { SAME } from './clock.ts';
import type { Slot, Span } from './part.ts';
import { GUITARS, type Player } from './player.ts';

/** The window belongs to the second half of its part. */
const LAST = 1;

/** Beats before the line on which a stutter strikes. A song in triplets has other steps. */
const STUTTER = {
  straight: [2, 3 / 2, 1, 3 / 4, 1 / 2, 1 / 4],
  triplet: [2, 5 / 3, 4 / 3, 1, 5 / 6, 4 / 6, 3 / 6, 2 / 6, 1 / 6],
};
/** A roll gets twice as dense in its second half. */
const ROLL = { straight: [1 / 2, 1 / 4], triplet: [1 / 3, 1 / 6] } as const;
const ROLL_FROM = 0.35;
/** So many beats before the drop it lets go, so that the kick falls into a gap. Chord, tune, cymbal and thin hats go on. */
const AIR = 1 / 2;

/** What is lit in `perc` while the pulse goes on. */
const PULSE_ROW = 4;
/** Over the turn it fades, by this much with every beat. */
const PULSE_FADE = 0.85;

/** How loud the held chord comes back in the middle of its window, because most recordings are over before that ends. */
const REPEAT = 0.6;
/** So long rings the shortest strum. */
const STRUM_S = 2;

/** Plays the window at the end of a part, if it has one. */
export function playEnding(player: Player) {
  const { ending } = player.part;
  if (!ending) return;
  MOVES[ending.move](player, ending.slot);
  holdChord(player, ending.slot);
  // A tune ends on the line, also where it is all that is left.
  player.lead(LAST, ending.slot);
}

const MOVES: Readonly<Record<Move, (player: Player, slot: Slot) => void>> = {
  /** Over the live song it is another one, or a quarter of all bridges would play one bar twice within seconds. */
  fill(player, slot) {
    const which = player.part.name === 'A' ? 'pickup' : 'fill';
    player.fill(which, slot);
    player.perc(player.at(LAST).perc, slot, new Set(Object.keys(player.pack[which])));
  },

  /** One stroke of everything, then only the hats, under a chord that rings and the tune if there is one. */
  stop(player, slot) {
    const { side, host, key } = player.part;
    const { drums, bass } = player.pack;
    const [first, rest] = [
      { from: slot.from, to: slot.from + 1 },
      { from: slot.from + 1, to: slot.to },
    ];
    player.light('drums', side, 2, first);
    for (const drum of Object.keys(drums[1]) as Drum[])
      player.hit(slot, host.genre, drum, first.from, 1);
    if (key) {
      player.light('bass', side, 2, first);
      const held = { slot, kit: host.genre, beat: first.from, until: first.to };
      player.note(held, bass.on, player.bassRootAt(first.from));
    }
    hats(player, slot, 1, rest);
  },

  /** One drum, faster and faster over the last two beats. */
  stutter(player, slot) {
    const { side, host } = player.part;
    const steps = STUTTER[host.isTriplet ? 'triplet' : 'straight'];
    const from = slot.to - steps[0]!;
    if (from > slot.from)
      player.drums('drums', { side, row: 1 }, slot, { from: slot.from, to: from });
    hats(player, slot, 1);
    player.light('fill', side, 2, { from, to: slot.to });
    for (const [i, before] of steps.entries())
      strikeStep(player, slot, player.pack.stutter, slot.to - before, (1 + i / steps.length) / 2);
  },

  break(player, slot) {
    hats(player, slot, 2);
    const { perc } = player.at(LAST);
    player.perc(perc.length ? perc : [player.part.side], slot);
  },

  /** One drum, twice as fast in its second half, that grows all the way. */
  roll(player, slot) {
    const { side, host, isAlone } = player.part;
    const { roll } = player.pack;
    if (!roll) return;
    player.light('fill', side, 2, slot);
    const half = (slot.to - slot.from) / 2;
    const [slow, fast] = ROLL[host.isTriplet ? 'triplet' : 'straight'].map((every) =>
      Array.from({ length: Math.round(half / every) }, (_, i) => i * every),
    );
    // Under the next song that one fills the gap already.
    const until = 2 * half - (isAlone ? AIR : 0);
    for (const beat of [...slow!, ...fast!.map((each) => half + each)]) {
      if (beat > until - SAME) continue;
      const strength = ROLL_FROM + (1 - ROLL_FROM) * (beat / (2 * half));
      strikeStep(player, slot, roll, slot.from + beat, strength);
    }
    hats(player, slot, 1);
    // Alone, nothing distracts from it.
    if (!isAlone) player.perc(player.at(LAST).perc, slot);
  },

  lift(player, slot) {
    player.drums('drums', { side: player.part.side, row: 1 }, slot);
    hats(player, slot);
    player.perc(player.at(LAST).perc, slot);
  },

  /** The cymbal that swells is not written here, because it peaks on the line. */
  swell(player, slot) {
    const { side, isAlone } = player.part;
    hats(player, slot);
    player.drums('drums', { side, row: 1 }, slot);
    player.perc(player.at(LAST).perc, slot);
    if (isAlone) player.bass({ side, row: 1 }, slot);
  },

  /** On every beat, or twice as often where the next genre counts twice as fast. */
  pulse(player, slot) {
    const { side, host } = player.part;
    hats(player, slot, 1);
    player.light('perc', side, PULSE_ROW, slot);
    const every = player.isSpeedingUp ? 1 / 2 : 1;
    for (let beat = slot.from; beat < slot.to; beat += every)
      player.hit(slot, host.genre, player.pack.pulse, beat, 1);
  },
};

/** The pulse goes on through the first bar of the next genre, which counts it as whole beats or as half ones. */
export function carryPulse(player: Player) {
  const { part, ends, pack } = player;
  const [slot] = part.halves;
  const { genre } = ends.a;
  player.light('perc', 'a', PULSE_ROW, { from: slot.from, to: slot.from + 4 });
  // Where the beats themselves swing, a straight half beat would stumble over them.
  const isEven = pack.swing?.of !== 1 && !part.host.isTriplet;
  const every = player.isSpeedingUp || !isEven ? 1 : 1 / 2;
  for (let beat = 0; beat < 4; beat += every)
    player.hit(slot, genre, PADS[genre].pulse, slot.from + beat, PULSE_FADE ** beat);
}

/** The hats of the routine, in a row of their own if the move asks for one. */
function hats(player: Player, slot: Slot, row?: number, span: Span = slot) {
  const { hats: pad } = player.at(LAST);
  if (pad) player.drums('hats', { side: pad.side, row: row ?? pad.row }, slot, span);
}

/** The steps of a song in triplets are thirds already, and do not swing. */
function strikeStep(player: Player, slot: Slot, drum: Drum, beat: number, strength: number) {
  const { host } = player.part;
  const at = host.isTriplet ? beat : player.clock.swung(beat);
  player.hit(slot, host.genre, drum, at, strength);
}

/**
 * The hinge of the harmony: before the turn a chord rings on that lies in both keys, and comes back once like an echo. It is
 * played even where the routine has no chords. Where the keys have no such chord, that of the live song rings on: without one
 * the band would be silent between the strokes, even in the fill of a slow jazz band.
 */
function holdChord(player: Player, slot: Slot) {
  const { key, isAlone } = player.part;
  const { chords } = player.at(LAST);
  if (!key || !isAlone) return;
  const side = chords?.side ?? 'a';
  const kit = player.genreOf(side);
  const { on } = PADS[kit].chords[2];
  const [from, to] = [player.ends.a.key, player.ends.b.key];
  const pivot = from && to && !isSame(from, to) ? pivotOf(from, to) : null;
  const chord = pivot ?? player.chordAt(slot.from);
  player.light('chords', side, 3, slot);
  if (GUITARS.has(on) && player.secondsOf(slot) <= STRUM_S)
    return player.chord({ slot, kit, beat: slot.from, until: slot.to }, on, chord);
  const middle = (slot.from + slot.to) / 2;
  player.chord({ slot, kit, beat: slot.from, until: middle }, on, chord);
  player.chord({ slot, kit, beat: middle, until: slot.to }, on, chord, REPEAT);
}
