// What a tap does. It always wins: what the DJ had planned from there on is thrown away and planned anew around it.
import { drawnInTurn } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import {
  addPhrase,
  lineAhead,
  openChapter,
  roomAt,
  sceneFor,
  withLine,
  writeAhead,
  type Loops,
} from './chapters.ts';
import {
  chapterAt,
  changeFrom,
  cutAt,
  endOf,
  lineAt,
  phraseAt,
  phrasesOf,
  soundingAt,
  type Moment,
} from './course.ts';
import { bedOf, fitsOver, hostsOf, loopsOf, songsIn } from './hand.ts';
import { diceFor, draw, freshness, steadyDiceFor } from './journey.ts';
import {
  BAR_BEATS,
  isDrum,
  isInBed,
  isOneHome,
  liesOver,
  LOOP_BEATS,
  PAD_LAYERS,
  PARTS,
  type Loop,
  type PadLayer,
  type SoundId,
} from './loops.ts';
import { canOpen } from './next.ts';
import type { Beat } from './score.ts';
import {
  BACK,
  ECHO_BEATS,
  echoEndAt,
  HALF_BEATS,
  IN_PERC,
  isKept,
  isSilent,
  isTwice,
  lastIn,
  NOTHING,
  settle,
  spareDrums,
  type Scene,
} from './stacks.ts';
import type { Asked, Hold, JamState, Line, LiveTap, Stack, Tap, Wait } from './state.ts';
import { thinOut } from './ways.ts';
import { isWish, withOwed, withWish } from './wishes.ts';

/** What the listener took out stays out for 32 bars, and what they put in stays for 16. */
const OUT_BEATS = 32 * BAR_BEATS;
const IN_BEATS = 16 * BAR_BEATS;
/** When nothing is left, the drums come back after so long at most. */
const SILENCE_BEATS = 4 * BAR_BEATS;
/** After the next bar line, a voice waits so long at most for the start of a sung line, and a riff for a bed that fits. */
const LEAD_WAIT_BEATS = 3 * BAR_BEATS;
const DROP_BEATS = 4 * BAR_BEATS;

/** Either all is done, or these loops have to be decoded first. A tap that can do nothing leaves the state as it is. */
type Outcome = { readonly state: JamState } | { readonly missing: readonly SoundId[] };

interface Ask {
  readonly state: JamState;
  readonly tap: LiveTap;
  readonly loops: Loops;
  readonly moment: Moment;
  /** Not a new tap: it waited for its loops, or another tap undid it. So it brings in what it was meant to, and no more. */
  readonly isLate: boolean;
}

/** A tap that has to wait for its loops is remembered. A second one on the same pad takes it back. */
export function withTap(before: JamState, tap: Tap, loops: Loops, moment: Moment): JamState {
  const state = { ...before, taps: before.taps + 1 };
  if (isWish(tap)) return withoutLosses(withWish(state, tap, loops, moment), loops, moment);
  const waiting = state.waiting.filter((wait) => !isSame(wait.tap, tap));
  if (waiting.length < state.waiting.length) return { ...state, waiting };
  const outcome = answer({ state, tap, loops, moment, isLate: false });
  if ('state' in outcome) return withoutLosses(outcome.state, loops, moment);
  return { ...state, waiting: [...waiting, { tap, sounds: outcome.missing }] };
}

/** Those whose loops have come count now. */
export function withLate(before: JamState, loops: Loops, moment: Moment): JamState {
  let state = before;
  for (const wait of before.waiting) {
    if (!state.waiting.includes(wait)) continue;
    const { tap } = wait;
    const outcome = answer({ state, tap, loops, moment, isLate: true });
    if ('state' in outcome) {
      const waiting = outcome.state.waiting.filter((each) => each !== wait);
      state = withoutLosses({ ...outcome.state, waiting }, loops, moment);
    } else if (!isSame(outcome.missing, wait.sounds)) {
      const later: Wait = { tap, sounds: outcome.missing };
      state = { ...state, waiting: state.waiting.map((each) => (each === wait ? later : each)) };
    }
  }
  return state;
}

/** Writes on when some time went by. A variation that was late can come now, and that takes back what was written. */
export function withTime(before: JamState, loops: Loops, moment: Moment): JamState {
  const state = withOwed(before, loops, moment);
  return state.asked.length
    ? withoutLosses(state, loops, moment)
    : writeAhead(state, loops, moment.beat);
}

/**
 * Writes on after a tap. What was tapped before it and is not heard yet can have been planned away. Then it is asked again.
 */
function withoutLosses(before: JamState, loops: Loops, moment: Moment): JamState {
  const open = before.asked.filter(({ from }) => from > moment.beat);
  let state = writeAhead({ ...before, asked: open }, loops, moment.beat);
  for (const { tap, layer, from } of open) {
    const hold = state.holds.find((each) => each.layer === layer && each.sound);
    // Another tap took it back.
    if (layer && !hold) continue;
    // The DJ may use the same loop later on, but the listener wants it now.
    const isThere = layer
      ? isKept(hold!, lineAt(state, from).stack)
      : phrasesOf(state).some((phrase) => phrase.kind === 'break' && phrase.from === from);
    if (isThere) continue;
    const holds = state.holds.filter((each) => each !== hold);
    const asked = state.asked.filter((each) => each.tap !== tap);
    const again = { ...state, holds, asked };
    const outcome = answer({ state: again, tap, loops, moment, isLate: true });
    state =
      'state' in outcome
        ? writeAhead(outcome.state, loops, moment.beat)
        : { ...again, waiting: [...again.waiting, { tap, sounds: outcome.missing }] };
  }
  return state;
}

function answer(ask: Ask): Outcome {
  const { state, tap, moment, isLate } = ask;
  switch (tap.type) {
    case 'drop':
      return { state: dropAt(ask) };
    case 'layer':
      if (!isIn(state, tap.layer, moment.beat)) return bringIn(ask, tap.layer);
      return { state: isLate ? state : takeOut(ask, tap.layer) };
    case 'loop':
      return putLoop(ask, tap.sound);
    case 'guest':
      return callGuest(ask);
  }
}

// ===== Single layers =====

/** It was tapped in and is not heard yet. What the listener holds can also be silent for longer, as in a change of tempo. */
const isAsked = ({ asked }: JamState, layer: PadLayer, beat: Beat): boolean =>
  asked.some((each) => each.layer === layer && each.from > beat);

/** What sounds in a layer, or was tapped and is still on its way. */
function soundIn(state: JamState, layer: PadLayer, beat: Beat): SoundId | undefined {
  const { holds, lines } = state;
  const now = soundingAt(state, beat)[layer];
  if (now) return now;
  // It rests before a line. After that it is back, or it was heard for the last time.
  if (lineAt(state, beat).stack[layer])
    return lineAt(state, endOf(phraseAt(state, beat))).stack[layer];
  if (!isAsked(state, layer, beat)) return undefined;
  const mine = holds.find((hold) => hold.layer === layer && hold.until > beat);
  return mine && lines.find(({ from, stack }) => from > beat && isKept(mine, stack))?.stack[layer];
}

export const isIn = (state: JamState, layer: PadLayer, beat: Beat): boolean =>
  soundIn(state, layer, beat) !== undefined;

const without = (stack: Stack, layer: PadLayer): Stack => {
  const { [layer]: _, ...others } = stack;
  return others;
};

/** What the DJ sees at a beat that is written already. */
const sceneAt = (state: JamState, beat: Beat, loops: Loops) =>
  sceneFor(
    { ...state, lines: state.lines.filter(({ from }) => from < beat), writtenTo: beat },
    chapterAt(state, beat),
    loops,
  );

/** The lines without one layer. Where it was the last one at the tap itself, nothing is left, and later something is. */
function leaving(state: JamState, layer: PadLayer, loops: Loops): (line: Line) => Line {
  let before: Stack = {};
  return (line) => {
    const rest = without(line.stack, layer);
    const scene = sceneAt(state, line.from, loops);
    before = settle(scene, rest, line.bed, line.from, isSilent(rest) ? before : rest);
    return { ...line, stack: before };
  };
}

function takeOut({ state: before, loops, moment: { beat } }: Ask, layer: PadLayer): JamState {
  const others = before.holds.filter((hold) => hold.layer !== layer);
  const holds: readonly Hold[] = [...others, { layer, sound: null, until: beat + OUT_BEATS }];
  const state = { ...cutAt(before, endOf(phraseAt(before, beat))), holds };
  const lines = changeFrom(state, beat, leaving(state, layer, loops));
  if (!isSilent(lineAt({ lines }, beat).stack)) return { ...state, lines };

  const back = BAR_BEATS * Math.floor((beat + SILENCE_BEATS) / BAR_BEATS);
  const drums = spareDrums(sceneAt(state, back, loops));
  const quiet = changeFrom(state, beat, (line) => ({ ...line, stack: NOTHING }));
  const isBack = back < state.writtenTo && !isSilent(drums);
  const short = BACK.map((each): Hold => ({ layer: each, sound: null, until: back }));
  return {
    ...state,
    holds: [...holds.filter((hold) => !short.some((each) => each.layer === hold.layer)), ...short],
    lines: isBack
      ? changeFrom({ lines: quiet }, back, (line) => ({ ...line, stack: drums }))
      : quiet,
  };
}

/** A loop that comes in, and where. */
interface Entry {
  readonly layer: PadLayer;
  readonly sound: SoundId;
  readonly from: Beat;
  /** The bed that carries the harmony from then on. */
  readonly bed: string;
}

/** From where on a layer may come in. Between two tempos everything waits for the new one. */
function openFrom({ state, moment: { now, beat, bar } }: Ask, layer: PadLayer): Beat {
  // Drums that are tapped on the first beat of a bar do not wait for the next one.
  const isFirstBeat = Math.floor(now) % BAR_BEATS === 0;
  const wish = isDrum(layer) && isFirstBeat ? beat : bar;
  const phrase = phraseAt(state, wish);
  const from = phrase.kind === 'hinge' ? endOf(phrase) : wish;
  return isDrum(layer) ? from : Math.max(from, echoGoneAt(state, from));
}

/** When the echo of the tempo before is gone, as heard from this beat. A hinge is the last phrase of its chapter. */
function echoGoneAt(state: JamState, beat: Beat): Beat {
  const { number } = chapterAt(state, beat);
  const near = state.chapters.slice(Math.max(0, number - 1), number + 1);
  return echoEndAt(
    near.flatMap(({ phrases }) => phrases.slice(-1)),
    beat,
  );
}

/** Where this loop can come in, if it can, over the bed that sounds there or over this one. */
function entryOf(ask: Ask, sound: SoundId, otherBed?: string): Entry | null {
  const { state } = ask;
  const { pack } = state;
  const { layer, room, enters } = pack.loops.get(sound)!;
  const start = openFrom(ask, layer);
  const wait = liesOver(layer) ? LEAD_WAIT_BEATS : 0;
  // Where the tempo changes meanwhile, it waits for the end of that echo too, if there is one.
  const isTurn = state.tempo.some(({ beat }) => beat > start && beat <= start + wait);
  const last = start + wait + (isTurn ? ECHO_BEATS : 0);
  for (let from = start; from <= last; from += BAR_BEATS) {
    if (!isDrum(layer) && from < echoGoneAt(state, from)) continue;
    const line = lineAt(state, from);
    const bed = otherBed ?? line.bed;
    const bar = ((from - line.anchor) / BAR_BEATS) % (LOOP_BEATS / BAR_BEATS);
    if (phraseAt(state, from).kind === 'hinge' || roomAt(state, from) !== room) continue;
    if (layer === 'voice' && !enters.includes(bar)) continue;
    const next = newBedAfter(state, from);
    if (next && !fitsOver(pack, sound, next)) continue;
    if (isInBed(layer) ? bedOf(pack, bed)[layer] === sound : fitsOver(pack, sound, bed))
      return { layer, sound, from, bed };
  }
  return null;
}

/** The bed that a new variation brings soon. Whatever does not fit it would have to leave again at once. */
function newBedAfter(state: JamState, beat: Beat, within = HALF_BEATS): string | undefined {
  const { bed } = lineAt(state, beat);
  const isNew = (line: Line) =>
    line.bed !== bed && !chapterAt(state, line.from).hand.beds.includes(bed);
  const soon = state.lines.filter(({ from }) => from > beat && from < beat + within);
  return soon.find(isNew)?.bed;
}

/** The loops without which it cannot come in: itself, and the bed if it brings another one. */
const needsOf = (state: JamState, { sound, bed, from }: Entry): readonly SoundId[] =>
  bed === lineAt(state, from).bed ? [sound] : [sound, ...Object.values(bedOf(state.pack, bed))];

/** The percussion and the drums of one song would sound twice. */
const rivalsOf = (layer: PadLayer): readonly PadLayer[] => {
  if (layer === 'perc') return IN_PERC;
  return layer === 'snare' || layer === 'hats' ? ['perc'] : [];
};

/** Puts one of these in: rather one that is decoded, and then rather not the one that was heard last. */
function choose(
  ask: Ask,
  entries: readonly Entry[],
  untilOf: (from: Beat) => Beat = (from) => from + IN_BEATS,
): Outcome {
  const { state, moment } = ask;
  const { lines } = state;
  const { ready, atHand } = ask.loops;
  const needs = (entry: Entry) => needsOf(state, entry);
  const possible = entries.filter((entry) => needs(entry).every((id) => atHand.has(id)));
  const isReady = (entry: Entry) => needs(entry).every((id) => ready.has(id));
  const heard = lines.filter(({ from }) => from <= moment.beat);
  const isNew = ({ sound, layer }: Entry) => lastIn(heard, layer) !== sound;
  const wishes: readonly ((entry: Entry) => boolean)[] = [
    (entry) => isReady(entry) && isNew(entry),
    isReady,
    isNew,
    () => true,
  ];
  const best = wishes.map((isWanted) => possible.filter(isWanted)).find(({ length }) => length > 0);
  const chanceOf = freshness(state.nights, []);
  const entry = draw(best ?? [], ({ sound }) => chanceOf(sound), diceFor(state, 'tap', 0));
  if (!entry) return { state };
  if (!isReady(entry)) return { missing: needs(entry) };
  return { state: putIn(ask, entry, untilOf(entry.from)) };
}

/** Without its voice, unless that is all that sounds. */
function hushed(line: Line): Line {
  const rest = without(line.stack, 'voice');
  return isSilent(rest) ? line : { ...line, stack: rest };
}

function putIn(
  { state: before, tap, moment }: Ask,
  { layer, sound, from, bed }: Entry,
  until: Beat,
): JamState {
  const { pack } = before;
  const rival = layer === 'voice' ? 'riff' : layer === 'riff' ? 'voice' : null;
  // What the listener put in there before has to go. What they took out stays out.
  const others = before.holds.filter(
    (hold) => hold.layer !== layer && !(hold.layer === rival && hold.sound),
  );
  const cut = cutAt(before, endOf(phraseAt(before, from)));
  const state = {
    ...cut,
    holds: [...others, { layer, sound, until }],
    asked: [...cut.asked.filter((each) => each.layer !== layer), { tap, layer, from }],
    // The last words are over before a riff begins.
    lines:
      layer === 'riff' && from > moment.beat ? changeFrom(cut, moment.beat, hushed) : cut.lines,
  };
  const come = (line: Line): Line => {
    let stack = rival ? without(line.stack, rival) : line.stack;
    if (bed !== line.bed) {
      const parts = bedOf(pack, bed);
      for (const part of ['bass', 'band'] as const)
        if (stack[part]) stack = { ...stack, [part]: parts[part] };
      for (const lead of ['riff', 'voice'] as const)
        if (stack[lead] && !fitsOver(pack, stack[lead], bed)) stack = without(stack, lead);
    }
    for (const other of rivalsOf(layer))
      if (isTwice(pack, stack[other], sound)) stack = without(stack, other);
    return { ...line, bed, stack: { ...stack, [layer]: sound } };
  };
  return { ...state, lines: changeFrom(state, from, come) };
}

const bringIn = (ask: Ask, layer: PadLayer): Outcome => choose(ask, entriesFor(ask, layer));

/** Whether a tap on a silent layer, or on a silent loop of the grid, would bring something in. */
export function canBringIn(
  state: JamState,
  tap: Extract<Tap, { type: 'layer' | 'loop' }>,
  loops: Loops,
  moment: Moment,
): boolean {
  const ask = { state, tap, loops, moment, isLate: false };
  const entries = tap.type === 'layer' ? entriesFor(ask, tap.layer) : entriesOf(ask, tap.sound);
  return entries.some((entry) => needsOf(state, entry).every((id) => loops.atHand.has(id)));
}

/** The grid shows so many loops of a layer next to those of the hand. */
const MOST_OTHERS = 6;

/**
 * The loops of one row of the grid: those of the hand and the one that sounds, and then others of the same style that
 * would fit now. Their order stays the same all night.
 */
export function loopsFor(
  state: JamState,
  layer: PadLayer,
  moment: Moment,
  loops: Loops,
): readonly SoundId[] {
  const { pack, chapters, nights } = state;
  if (!chapters.length) return [];
  const chapter = chapterAt(state, moment.beat);
  const { hand } = chapter;
  const own = isInBed(layer) ? hand.beds.map((bed) => bedOf(pack, bed)[layer]) : hand[layer];
  const now = lineAt(state, moment.beat).stack[layer];
  const first = [...new Set([...own, ...(now ? [now] : [])])];
  const chanceOf = freshness(nights, []);
  const others = drawnInTurn(
    loopsOf(pack, layer, chapter).filter(({ id }) => !first.includes(id)),
    ({ id }) => chanceOf(id),
    steadyDiceFor(state, 'order', PARTS.length + PAD_LAYERS.indexOf(layer)),
  ).map(({ id }) => id);
  const fits = (sound: SoundId) => canBringIn(state, { type: 'loop', sound }, loops, moment);
  const fitting: SoundId[] = [];
  for (const sound of others) if (fitting.length < MOST_OTHERS && fits(sound)) fitting.push(sound);
  return [...first, ...fitting];
}

/** Out of the hand of the variation that plays when the layer can come in, or else out of its style. */
function entriesFor(ask: Ask, layer: PadLayer): readonly Entry[] {
  const { pack } = ask.state;
  const from = openFrom(ask, layer);
  const chapter = chapterAt(ask.state, from);
  const { hand } = chapter;
  const { stack, bed } = lineAt(ask.state, from);
  if (isInBed(layer)) {
    const partner = stack[layer === 'bass' ? 'band' : 'bass'];
    const leads = [stack.riff, stack.voice].filter((id) => id !== undefined);
    const fits = (other: string) => leads.every((id) => fitsOver(pack, id, other));
    // While the other half of the bed sounds, only its own half will do.
    const beds = partner ? [bed] : [bed, ...hand.beds.filter(fits)];
    return [...new Set(beds)].flatMap((id) => entryOf(ask, bedOf(pack, id)[layer], id) ?? []);
  }
  const only = (sounds: readonly SoundId[]): readonly Entry[] => {
    const all = sounds.flatMap((sound) => entryOf(ask, sound) ?? []);
    const fit = all.filter(({ sound }) =>
      rivalsOf(layer).every((other) => !isTwice(pack, stack[other], sound)),
    );
    const entries = fit.length ? fit : all;
    const soonest = Math.min(...entries.map((entry) => entry.from));
    return layer === 'riff' ? entries.filter((entry) => entry.from === soonest) : entries;
  };
  const own = only(hand[layer]);
  return own.length ? own : only(loopsOf(pack, layer, chapter).map(({ id }) => id));
}

/** One loop of the grid. If it does not fit the bed that sounds, a bed of the hand comes with it. */
function putLoop(ask: Ask, sound: SoundId): Outcome {
  const { state, moment, isLate } = ask;
  const loop = state.pack.loops.get(sound);
  if (!loop) return { state };
  const { layer } = loop;
  const isOnItsWay =
    isAsked(state, layer, moment.beat) && state.holds.some((hold) => hold.sound === sound);
  if (isOnItsWay || soundIn(state, layer, moment.beat) === sound)
    return { state: isLate ? state : takeOut(ask, layer) };
  return choose(ask, entriesOf(ask, sound));
}

/** The soonest way in for one loop, over the bed that sounds or over one of the hand. */
function entriesOf(ask: Ask, sound: SoundId): readonly Entry[] {
  const { layer, bed: own } = ask.state.pack.loops.get(sound)!;
  const { hand } = chapterAt(ask.state, openFrom(ask, layer));
  // A bass or a band brings its other half along, whatever the hand has.
  const others = own && isInBed(layer) ? [own] : hand.beds;
  const entries = [undefined, ...others].flatMap((bed) => entryOf(ask, sound, bed) ?? []);
  return entries.toSorted((a, b) => a.from - b.from).slice(0, 1);
}

/**
 * A voice or a riff of a song that the variation that plays at this beat is not made of. While two of them are mixed, the
 * one before is still at home.
 */
export function isGuest(state: JamState, sound: SoundId, beat: Beat): boolean {
  const { pack, chapters } = state;
  const { layer, songId } = pack.loops.get(sound)!;
  const { number, turn } = chapterAt(state, beat);
  const hosts = chapters.slice(Math.max(0, beat < turn[1] ? number - 1 : number), number + 1);
  return liesOver(layer) && !hosts.some(({ hand }) => songsIn(pack, hand).includes(songId));
}

const LEADS = ['voice', 'riff'] as const;

/** The layer in which a guest sounds, or was called and is still on its way. */
function guestIn(state: JamState, beat: Beat): PadLayer | undefined {
  const { stack } = lineAt(state, beat);
  const isIts = (sound: SoundId | undefined | null) =>
    sound ? isGuest(state, sound, beat) : false;
  const heldSound = (layer: PadLayer) => state.holds.find((hold) => hold.layer === layer)?.sound;
  // One that comes only with the next variation can be of the song that still plays, and is a guest all the same.
  const isCalled = (layer: PadLayer) =>
    state.asked.some(
      (each) => each.tap.type === 'guest' && each.layer === layer && each.from > beat,
    );
  return (
    LEADS.find((layer) => isIts(stack[layer])) ??
    LEADS.find((layer) => isIts(heldSound(layer)) && isIn(state, layer, beat)) ??
    LEADS.find((layer) => heldSound(layer) && isCalled(layer))
  );
}

/**
 * Where this loop can come in as a guest, if it can: only where the variation that plays by then has its genre for a host,
 * because the others fit the chords and not the mood.
 */
function guestEntryOf(ask: Ask, loop: Loop): Entry | null {
  const { state, loops } = ask;
  const entry = loops.atHand.has(loop.id) ? entryOf(ask, loop.id) : null;
  if (!entry || !isGuest(state, loop.id, entry.from)) return null;
  const hosts = hostsOf(state.pack, chapterAt(state, entry.from));
  return hosts.some((host) => isOneHome(host, loop)) ? entry : null;
}

/** All voices and riffs that could come as a guest: those of the hosts of this variation, and of the ones written after it. */
function guestsFor({ state, moment }: Ask): readonly Loop[] {
  const { pack, chapters } = state;
  const soon = chapters.slice(chapterAt(state, moment.beat).number);
  const hosts = soon.flatMap((chapter) => hostsOf(pack, chapter));
  return [...new Set(LEADS.flatMap((lead) => hosts.flatMap((host) => loopsOf(pack, lead, host))))];
}

/**
 * A voice of a near style, or a riff if none fits, or else one of another song of the same style: some styles have no near
 * one in their tempo. Those that can stay come first. It stays up to a line between two phrases, for 8 bars at least.
 */
function callGuest(ask: Ask): Outcome {
  const { state, moment, isLate } = ask;
  const { pack } = state;
  const out = guestIn(state, moment.beat);
  if (out) return { state: isLate ? state : takeOut(ask, out) };

  const untilOf = (from: Beat) => {
    const end = endOf(phraseAt(state, from));
    return end - from >= LOOP_BEATS ? end : end + LOOP_BEATS;
  };
  const guests = guestsFor(ask).flatMap((loop) => guestEntryOf(ask, loop) ?? []);
  const isAtHome = ({ sound, from }: Entry) =>
    pack.loops.get(sound)!.style === chapterAt(state, from).style;
  // The chords can change before its 8 bars are over.
  const canStay = ({ sound, from }: Entry) => {
    const bed = newBedAfter(state, from, LOOP_BEATS);
    return !bed || fitsOver(pack, sound, bed);
  };
  // One of the same style that stays is better than one of another style that has to leave after 4 bars.
  for (const some of [guests.filter(canStay), guests])
    for (const isFar of [true, false])
      for (const lead of LEADS) {
        const entries = some.filter((each) => each.layer === lead && isAtHome(each) !== isFar);
        if (entries.length) return choose(ask, entries, untilOf);
      }
  return { state };
}

/** Whether a tap on Guest would do anything: bring one in, or take out the one that is there or on its way. */
export function canCallGuest(state: JamState, loops: Loops, moment: Moment): boolean {
  if (!state.chapters.length) return false;
  const tap = { type: 'guest' } as const;
  if (state.waiting.some((wait) => isSame(wait.tap, tap)) || guestIn(state, moment.beat))
    return true;
  const ask: Ask = { state, tap, loops, moment, isLate: false };
  return guestsFor(ask).some((loop) => guestEntryOf(ask, loop) !== null);
}

// ===== Drop =====

/** The first line of 4 bars from here on, counted from the start of a phrase. */
const lineOfFour = (anchor: Beat, beat: Beat): Beat =>
  anchor + HALF_BEATS * Math.ceil((beat - anchor) / HALF_BEATS);

/** Everything but the band, a riff and the hats leaves, and comes back at once on a line of 4 bars, at least 4 bars later. */
function dropAt({ state, tap, loops, moment: { beat, bar }, isLate }: Ask): JamState {
  // One is on its way already.
  if (phraseAt(state, beat).kind === 'break') return state;
  // The newest wish wins, and this one is for everything.
  const asked: Asked = { tap, layer: null, from: bar };
  const short = state.holds.map((hold) => ({ ...hold, until: Math.min(hold.until, bar) }));
  const open: JamState = isLate
    ? { ...state, asked: [...state.asked, asked] }
    : { ...state, asked: [asked], holds: short, waiting: [] };
  // What the listener took out just before stays out until everything comes back.
  const outs = state.holds.filter(({ sound }) => sound === null);
  const thinned = (scene: Scene, beats: number, isNew: boolean) =>
    thinOut({ ...scene, holds: [...scene.holds, ...outs] }, beats, isNew);
  const hinge = phrasesOf(state).find(
    (phrase) => phrase.kind === 'hinge' && phrase.from < bar && endOf(phrase) >= bar,
  );
  if (hinge) {
    // The new tempo begins first, and right with the break. If its loops are late, it does not begin after this hinge.
    const cut = cutAt(open, endOf(hinge));
    if (!canOpen(cut.pack, cut.next.hand, loops.ready)) return state;
    const opened = openChapter(cut, loops, 'hinge');
    const scene = sceneFor(opened, opened.chapters.at(-1)!, loops);
    const thin = addPhrase(opened, scene, thinned(scene, DROP_BEATS, true));
    return { ...shifted(thin), asked: open.asked.with(-1, { ...asked, from: scene.at }) };
  }
  const from = Math.max(bar, BAR_BEATS);
  const cut = cutAt(open, from);
  const { anchor } = cut.lines.at(-1)!;
  const end = lineOfFour(anchor, from + DROP_BEATS);
  const chapter = cut.chapters.at(-1)!;
  const scene = sceneFor(cut, chapter, loops);
  const draft = thinned(scene, end - from, false);
  const thin = addPhrase(cut, scene, draft, anchor);
  // If the next variation was to come meanwhile, or right after it, it comes with the drop.
  const isWithIt =
    lineAhead(cut) < end + HALF_BEATS &&
    cut.next.room === chapter.room &&
    canOpen(cut.pack, cut.next.hand, loops.ready);
  return isWithIt ? withLine(thin, end) : shifted(thin);
}

/** The chapter ends on a whole phrase again, counted from here, and not before the drop was heard. */
function shifted(state: JamState): JamState {
  const { writtenTo, next } = state;
  const phrases = Math.round((lineAhead(state) - writtenTo) / LOOP_BEATS);
  const line = writtenTo + LOOP_BEATS * Math.max(1, phrases);
  return withLine({ ...state, next: { ...next, way: null } }, line);
}
