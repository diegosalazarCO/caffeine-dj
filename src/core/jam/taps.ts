// What a tap does. It always wins: what the DJ had planned from there on is thrown away and planned anew around it.
import { isSame } from '../lib/same.ts';
import {
  HALF_BEATS,
  HINGE_BEATS,
  isKept,
  isSilent,
  lastIn,
  settle,
  spareBeat,
  thinOut,
} from './arrange.ts';
import {
  addPhrase,
  beginChapter,
  beginsAfter,
  canOpen,
  dealAll,
  diceFor,
  lineOfFour,
  openChapter,
  roomAt,
  sceneFor,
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
} from './course.ts';
import { bedOf, fitsOver, isOneSong, openingOf } from './hand.ts';
import { draw, freshness } from './journey.ts';
import {
  BAR_BEATS,
  LOOP_BEATS,
  STYLE,
  type PadLayer,
  type SoundId,
  type StyleId,
} from './loops.ts';
import type { Beat } from './score.ts';
import type { Asked, Hand, Hold, JamState, Line, NextChapter, Stack, Tap, Wait } from './state.ts';

/** When something happens. */
export interface Moment {
  /** The audio clock in beats, with its fraction. */
  readonly now: Beat;
  /** The first whole beat that can still be changed, and the first bar line. */
  readonly beat: Beat;
  readonly bar: Beat;
}

/** What the listener took out stays out for 32 bars, and what they put in stays for 16. */
const OUT_BEATS = 32 * BAR_BEATS;
const IN_BEATS = 16 * BAR_BEATS;
/** When nothing is left, the drums come back after so long at most. */
const SILENCE_BEATS = 4 * BAR_BEATS;
/** After the next bar line, a voice waits so long at most for the start of a sung line, and a riff for a bed that fits. */
const LEAD_WAIT_BEATS = 3 * BAR_BEATS;
/** The echo of the old key has to be gone before a new bed, voice or riff comes in. */
const ECHO_BEATS = 2 * BAR_BEATS;
const DROP_BEATS = 4 * BAR_BEATS;

/** Either all is done, or these loops have to be decoded first. A tap that can do nothing leaves the state as it is. */
type Outcome =
  { readonly state: JamState } | { readonly missing: readonly SoundId[]; readonly hand?: Hand };

interface Ask {
  readonly state: JamState;
  readonly tap: Tap;
  readonly loops: Loops;
  readonly moment: Moment;
  /** Not a new tap: it waited for its loops, or another tap undid it. So it brings in what it was meant to, and no more. */
  readonly isLate: boolean;
  /** The one whose loops a style waited for. Another one would have to be fetched all over again. */
  readonly hand?: Hand | undefined;
}

/** A tap that has to wait for its loops is remembered. A second one on the same pad takes it back. */
export function withTap(before: JamState, asked: Tap, loops: Loops, moment: Moment): JamState {
  // The style that was planned at the time of the tap, also if it has to wait.
  const tap: Tap =
    asked.type === 'next' && !isTurning(before, moment.now)
      ? { type: 'style', style: plannedAt(before, moment.now).style }
      : asked;
  const state = { ...before, taps: before.taps + 1 };
  const others = state.waiting.filter((wait) => !isSame(wait.tap, tap));
  if (others.length < state.waiting.length) {
    // Nobody taps a style twice to stay where they are: they are in a hurry.
    return tap.type === 'style' ? state : { ...state, waiting: others };
  }
  const outcome = answer({ state, tap, loops, moment, isLate: false });
  if ('state' in outcome) return withoutLosses(outcome.state, loops, moment);
  // There is only one place to go to at a time.
  const rest = others.filter((wait) => tap.type !== 'style' || wait.tap.type !== 'style');
  return { ...state, waiting: [...rest, waitFor(tap, outcome)] };
}

const waitFor = (tap: Tap, { missing, ...rest }: Extract<Outcome, { missing: unknown }>): Wait => ({
  ...{ tap, sounds: missing },
  ...rest,
});

/** Those whose loops have come count now. */
export function withLate(before: JamState, loops: Loops, moment: Moment): JamState {
  let state = before;
  for (const wait of before.waiting) {
    if (!state.waiting.includes(wait)) continue;
    const { tap, hand } = wait;
    const outcome = answer({ state, tap, loops, moment, isLate: true, hand });
    if ('state' in outcome) {
      const waiting = outcome.state.waiting.filter((each) => each !== wait);
      state = withoutLosses({ ...outcome.state, waiting }, loops, moment);
    } else if (!isSame(outcome.missing, wait.sounds)) {
      const later = waitFor(tap, outcome);
      state = { ...state, waiting: state.waiting.map((each) => (each === wait ? later : each)) };
    }
  }
  return state;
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
        : { ...again, waiting: [...again.waiting, waitFor(tap, outcome)] };
  }
  return state;
}

function answer(ask: Ask): Outcome {
  const { state, tap, moment, isLate } = ask;
  switch (tap.type) {
    case 'style':
      return goTo(ask, tap.style);
    case 'next':
      // The DJ is on the way already.
      return { state };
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
  const drums = spareBeat(sceneAt(state, back, loops), 'drums');
  const quiet = changeFrom(state, beat, (line) => ({ ...line, stack: {} }));
  const isBack = back < state.writtenTo && drums;
  return {
    ...state,
    holds: [
      ...holds.filter((hold) => hold.layer !== 'drums'),
      { layer: 'drums', sound: null, until: back },
    ],
    lines: isBack
      ? changeFrom({ lines: quiet }, back, (line) => ({ ...line, stack: { drums } }))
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

const isBeat = (layer: PadLayer) => layer === 'drums' || layer === 'shakers';

/** From where on a layer may come in. Between two tempos everything waits for the new one. */
function openFrom({ state, moment: { now, beat, bar } }: Ask, layer: PadLayer): Beat {
  // Drums that are tapped on the first beat of a bar do not wait for the next one.
  const isFirstBeat = Math.floor(now) % BAR_BEATS === 0;
  const wish = isBeat(layer) && isFirstBeat ? beat : bar;
  const phrase = phraseAt(state, wish);
  const from = phrase.kind === 'hinge' ? endOf(phrase) : wish;
  return isBeat(layer) ? from : Math.max(from, echoEndAt(state, from));
}

/** When the echo of the tempo before is gone, as heard from this beat. */
function echoEndAt({ tempo }: JamState, beat: Beat): Beat {
  const last = tempo.findLast((each) => each.beat <= beat && each.beat > 0);
  return last ? last.beat + ECHO_BEATS : 0;
}

/** Where this loop can come in, if it can, over the bed that sounds there or over this one. */
function entryOf(ask: Ask, sound: SoundId, otherBed?: string): Entry | null {
  const { state } = ask;
  const { pack } = state;
  const { layer, room, enters } = pack.loops.get(sound)!;
  const isPart = layer === 'bass' || layer === 'band';
  const start = openFrom(ask, layer);
  const wait = layer === 'voice' || layer === 'riff' ? LEAD_WAIT_BEATS : 0;
  // Where the tempo changes meanwhile, it waits for the end of that echo too.
  const isTurn = state.tempo.some(({ beat }) => beat > start && beat <= start + wait);
  const last = start + wait + (isTurn ? ECHO_BEATS : 0);
  for (let from = start; from <= last; from += BAR_BEATS) {
    if (!isBeat(layer) && from < echoEndAt(state, from)) continue;
    const line = lineAt(state, from);
    const bed = otherBed ?? line.bed;
    const bar = ((from - line.anchor) / BAR_BEATS) % (LOOP_BEATS / BAR_BEATS);
    if (phraseAt(state, from).kind === 'hinge' || roomAt(state, from) !== room) continue;
    if (layer === 'voice' && !enters.includes(bar)) continue;
    const next = newBedAfter(state, from);
    if (next && !fitsOver(pack, sound, next)) continue;
    if (isPart ? bedOf(pack, bed)[layer] === sound : fitsOver(pack, sound, bed))
      return { layer, sound, from, bed };
  }
  return null;
}

/** The bed that a new style brings within 4 bars. Whatever does not fit it would have to leave again at once. */
function newBedAfter(state: JamState, beat: Beat): string | undefined {
  const { bed } = lineAt(state, beat);
  const isNew = (line: Line) =>
    line.bed !== bed && !chapterAt(state, line.from).hand.beds.includes(bed);
  const soon = state.lines.filter(({ from }) => from > beat && from < beat + HALF_BEATS);
  return soon.find(isNew)?.bed;
}

/** The loops without which it cannot come in: itself, and the bed if it brings another one. */
const needsOf = (state: JamState, { sound, bed, from }: Entry): readonly SoundId[] =>
  bed === lineAt(state, from).bed ? [sound] : [sound, ...Object.values(bedOf(state.pack, bed))];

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
  const chanceOf = freshness(state.nights, new Set());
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
    const other = layer === 'drums' ? 'shakers' : layer === 'shakers' ? 'drums' : null;
    const same = other && stack[other];
    if (other && same && isOneSong(pack, same, sound)) stack = without(stack, other);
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

/** Out of the hand of the chapter that plays when the layer can come in. */
function entriesFor(ask: Ask, layer: PadLayer): readonly Entry[] {
  const { pack } = ask.state;
  const from = openFrom(ask, layer);
  const { hand } = chapterAt(ask.state, from);
  const { stack, bed } = lineAt(ask.state, from);
  const only = (sounds: readonly SoundId[]) => sounds.flatMap((sound) => entryOf(ask, sound) ?? []);
  switch (layer) {
    case 'drums':
    case 'shakers': {
      const all = only(hand[layer]);
      const other = stack[layer === 'drums' ? 'shakers' : 'drums'];
      const fit = all.filter(({ sound }) => !other || !isOneSong(pack, sound, other));
      return fit.length ? fit : all;
    }
    case 'riff': {
      const all = only(hand.riffs);
      const soonest = Math.min(...all.map((entry) => entry.from));
      return all.filter((entry) => entry.from === soonest);
    }
    case 'voice':
      return only(hand.voices);
    default: {
      const partner = stack[layer === 'bass' ? 'band' : 'bass'];
      const leads = [stack.riff, stack.voice].filter((id) => id !== undefined);
      const fits = (other: string) => leads.every((id) => fitsOver(pack, id, other));
      // While the other half of the bed sounds, only its own half will do.
      const beds = partner ? [bed] : [bed, ...hand.beds.filter(fits)];
      return [...new Set(beds)].flatMap((id) => entryOf(ask, bedOf(pack, id)[layer], id) ?? []);
    }
  }
}

/** One loop of the grid. If it does not fit the bed that sounds, the other bed of the hand comes with it. */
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
  const { layer } = ask.state.pack.loops.get(sound)!;
  const { hand } = chapterAt(ask.state, openFrom(ask, layer));
  const entries = [undefined, ...hand.beds].flatMap((bed) => entryOf(ask, sound, bed) ?? []);
  return entries.toSorted((a, b) => a.from - b.from).slice(0, 1);
}

/** A voice of another style, or a riff if none fits. It stays up to a line between two phrases, for 8 bars at least. */
function callGuest(ask: Ask): Outcome {
  const { state, loops, moment, isLate } = ask;
  const { pack } = state;
  const { stack } = lineAt(state, moment.beat);
  const { style } = chapterAt(state, moment.beat);
  const isGuest = (sound: SoundId | undefined | null) =>
    sound ? pack.loops.get(sound)!.style !== style : false;
  const leads = ['voice', 'riff'] as const;
  const heldIn = (layer: PadLayer) => state.holds.find((hold) => hold.layer === layer)?.sound;
  const out =
    leads.find((layer) => isGuest(stack[layer])) ??
    leads.find((layer) => isGuest(heldIn(layer)) && isIn(state, layer, moment.beat));
  if (out) return { state: isLate ? state : takeOut(ask, out) };

  const untilOf = (from: Beat) => {
    const end = endOf(phraseAt(state, from));
    return end - from >= LOOP_BEATS ? end : end + LOOP_BEATS;
  };
  for (const layer of leads) {
    const { style: host } = chapterAt(state, openFrom(ask, layer));
    const entries = [...pack.loops.values()]
      .filter((loop) => loop.layer === layer && loop.style !== host && loops.atHand.has(loop.id))
      .flatMap(({ id }) => entryOf(ask, id) ?? []);
    // The one of the hand is decoded already, so it comes first.
    if (entries.length) return choose(ask, entries, untilOf);
  }
  return { state };
}

// ===== Drop =====

/** Everything but the band leaves, and comes back at once on a line of 4 bars, at least 4 bars later. */
function dropAt({ state, tap, loops, moment: { beat, bar }, isLate }: Ask): JamState {
  // One is on its way already.
  if (phraseAt(state, beat).kind === 'break') return state;
  // The newest wish wins, and this one is for everything.
  const asked: readonly Asked[] = [{ tap, layer: null, from: bar }];
  const open = isLate
    ? { ...state, asked: [...state.asked, ...asked] }
    : {
        ...state,
        asked,
        holds: [],
        waiting: state.waiting.filter(({ tap: { type } }) => type === 'style'),
      };
  const hinge = phrasesOf(state).find(
    (phrase) => phrase.kind === 'hinge' && phrase.from <= bar && endOf(phrase) >= bar,
  );
  if (hinge && (hinge.from < bar || chapterAt(state, endOf(hinge)).tapped)) {
    // The new tempo begins first, with nothing but its shakers.
    const opened = openChapter(cutAt(open, endOf(hinge)), loops, 'hinge');
    const scene = sceneFor(opened, opened.chapters.at(-1)!, loops);
    const random = diceFor(opened, 'phrase', scene.at);
    const thin = addPhrase(opened, scene, thinOut(scene, DROP_BEATS, true, random));
    return { ...shifted(thin), asked: open.asked.with(-1, { ...asked[0]!, from: scene.at }) };
  }
  const from = Math.max(bar, BAR_BEATS);
  const cut = cutAt(open, from);
  const { anchor, beatAnchor } = cut.lines.at(-1)!;
  const end = lineOfFour(anchor, from + DROP_BEATS);
  const scene = sceneFor(cut, cut.chapters.at(-1)!, loops);
  const draft = thinOut(scene, end - from, false, diceFor(cut, 'phrase', from));
  const thin = addPhrase(cut, scene, draft, { anchor, beatAnchor });
  // A style that was tapped just before comes with the drop.
  return cut.next.tapped
    ? { ...thin, next: { ...thin.next, from: end, way: 'drop' } }
    : shifted(thin);
}

/** The chapter ends on a whole phrase again, counted from here, and not before the drop was heard. */
function shifted(state: JamState): JamState {
  const { writtenTo, next, chapters } = state;
  const { style } = chapters.at(-1)!;
  const hingeBeats = beginsAfter(0, style, next.style);
  const phrases = Math.round((next.from - hingeBeats - writtenTo) / LOOP_BEATS);
  const end = writtenTo + LOOP_BEATS * Math.max(1, phrases);
  return { ...state, next: { ...next, from: end + hingeBeats, way: null } };
}

// ===== Styles =====

/** The one that the DJ goes to next, as long as it is not on the way. */
function plannedAt({ chapters, next }: JamState, now: Beat): Pick<NextChapter, 'style' | 'hand'> {
  return chapters.find(({ turn, number }) => number > 0 && turn[0] > now) ?? next;
}

const isTurn = ({ turn: [from, to] }: { turn: readonly [Beat, Beat] }, now: Beat) =>
  from <= now && now < to;

/** The DJ is on the way from one style into the next. */
const isTurning = ({ chapters }: JamState, now: Beat): boolean =>
  chapters.some((chapter) => isTurn(chapter, now));

/** Whether this style is on its way already, by a tap or by the DJ. */
export const isComing = ({ chapters }: JamState, style: StyleId, now: Beat): boolean =>
  chapters.some(
    (chapter) =>
      chapter.style === style && (isTurn(chapter, now) || (chapter.tapped && chapter.from > now)),
  );

function goTo({ state, loops, moment, hand: known }: Ask, style: StyleId): Outcome {
  if (isComing(state, style, moment.now)) return { state };
  const planned = plannedAt(state, moment.now);
  const dealt = known ?? (planned.style === style ? planned.hand : state.places.get(style));
  const hand =
    dealt && canOpen(state, dealt, loops.atHand) ? dealt : dealAll(state, loops.atHand).get(style);
  if (!hand) return { state };
  if (!canOpen(state, hand, loops.ready)) return { missing: openingOf(state.pack, hand), hand };
  const free = { ...state, holds: [], waiting: [], asked: [] };
  return { state: turnTo(free, style, hand, loops, moment) };
}

/** Writes down that this style is next, and from where on. Its first phrases are written with the others. */
function turnTo(
  state: JamState,
  style: StyleId,
  hand: Hand,
  loops: Loops,
  { bar }: Moment,
): JamState {
  const { room } = STYLE[style];
  const nextWith = (from: Beat, way: NextChapter['way']): NextChapter => ({
    ...{ style, hand, from, way },
    tapped: true,
  });
  if (bar === 0) {
    // Not a beat was heard yet, so the night simply begins with it.
    const tempo = [{ beat: 0, frame: state.tempo[0]!.frame, room }];
    return beginChapter({ ...cutAt(state, 0), tempo, next: nextWith(0, 'open') }, loops, 'open');
  }
  const old = roomAt(state, bar - 1);
  const hinge = phrasesOf(state).find(
    (phrase) => phrase.kind === 'hinge' && phrase.from < bar && endOf(phrase) >= bar,
  );
  // The band rings out already, and after that any tempo can begin.
  if (hinge && (room !== old || endOf(hinge) === bar)) {
    const end = endOf(hinge);
    return { ...cutAt(state, end), next: nextWith(end, 'hinge') };
  }
  const cut = cutAt(state, bar);
  if (room !== old) return { ...cut, next: nextWith(bar + HINGE_BEATS, 'hinge') };
  return { ...cut, next: nextWith(bar, 'now') };
}
