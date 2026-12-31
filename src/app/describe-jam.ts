// What the screen gets of the live Remixer. A variation is shown as if it were a song, so everything that knows songs
// works for it as well.
import { endOf, phraseAt } from '../core/jam/course.ts';
import { openingOf, soundOf, soundsOf } from '../core/jam/hand.ts';
import {
  againOf,
  canBringIn,
  canCallGuest,
  canBrowse,
  canHurry,
  canSwap,
  isGuest,
  loopsFor,
  momentAt,
  MOST_ROUNDS,
  nextVariation,
  playsBefore,
  type Chapter,
  type Hand,
  type JamState,
  type Loops,
  type Moment,
  type Tap,
  type Way,
} from '../core/jam/jam.ts';
import {
  BAR_BEATS,
  bpmOf,
  liesOver,
  PAD_LAYERS,
  PARTS,
  SAMPLE_RATE,
  STYLE,
  STYLES,
  type Loop,
  type Pack,
  type PadLayer,
  type SoundId,
  type StyleId,
} from '../core/jam/loops.ts';
import { beatOf, frameOf, type Beat, type Clip } from '../core/jam/score.ts';
import { isKept } from '../core/jam/stacks.ts';
import { asShare } from '../core/lib/share.ts';
import type { PlanStyle } from '../core/plan.ts';
import type { Track } from '../core/ports.ts';
import type {
  AgainView,
  GuestView,
  HandRow,
  JamReport,
  JamView,
  LayerView,
  NextView,
  PadState,
  PlaceView,
} from './jam-view.ts';
import { DOING, type DeckView, type SessionView } from './view.ts';

/** A pad counts down from here, and the next variation gets ready this long before its turn. */
const NEAR_BEATS = 4 * BAR_BEATS;
/** The songs that are named, by how well they can be recognised. */
const BEST_HEARD = ['voice', 'riff', 'band', 'bass', 'kick', 'snare', 'hats', 'perc'] as const;
const MOST_NAMED = 3;

/** The words for each way into the next variation are those for the mix of songs that is most like it. */
const LIKE: Readonly<Record<Way, PlanStyle>> = {
  open: 'blend',
  carry: 'blend',
  guest: 'relay',
  drop: 'dropCut',
  cut: 'dropCut',
  // The old band leaves under a filter that opens. Only some changes of tempo have an echo.
  hinge: 'sweep',
};

export type JamMoment = Pick<
  SessionView,
  'phase' | 'live' | 'next' | 'bpm' | 'locked' | 'mix' | 'message' | 'canMixNext'
>;

/** What there is of the loops, and how it went so far. */
export interface Stock extends Loops {
  /** On the phone, as a file at least. */
  readonly holds: (sound: SoundId) => boolean;
  /** The hand that took the place of one that cannot be had any more, which was not the choice of the listener. */
  readonly standIn?: Hand | null;
  /** The genres without enough loops are left out. */
  readonly hidesMissing?: boolean;
  readonly report: JamReport;
}

/** What plays, for the parts of the screen that know songs. From the start on. */
export function describeJamMoment(
  state: JamState,
  ready: ReadonlySet<SoundId>,
  nowFrame: number,
): JamMoment {
  const beat = beatOf(state.tempo, nowFrame);
  const moment = momentAt(state, nowFrame);
  const { live, coming } = onStage(state, beat);
  const near = coming && beat >= coming.turn[0] - NEAR_BEATS ? coming : null;
  const phase = !near ? 'CRUISING' : beat < near.turn[0] ? 'PHASE_LOCKING' : 'TRANSITIONING';
  const next = nextView(state, live, coming, ready);
  const drop = dropAt(state, beat, moment);
  // What comes next, and when, is on its own card.
  const announced = () => {
    if (drop !== null) return inBars('Drop', drop - beat);
    return phase === 'TRANSITIONING' ? DOING[LIKE[near!.way]] : null;
  };
  return {
    phase,
    live: liveView(state, live, coming, near !== null, beat),
    next: near ? { ...next, ...countIn(state, near, beat) } : next,
    bpm: bpmAt(state, beat),
    locked: phase === 'TRANSITIONING' && live.room === near!.room,
    mix: near && {
      share: asShare((beat - near.turn[0]) / (near.turn[1] - near.turn[0])),
      lengthS: secondsBetween(state, ...near.turn),
    },
    message: announced(),
    canMixNext: canHurry(state, moment),
  };
}

/** The variation that plays, and the one that is being mixed in, by the ids of their tracks. */
export function variationsHeard(state: JamState, nowFrame: number) {
  const beat = beatOf(state.tempo, nowFrame);
  const { live, coming } = onStage(state, beat);
  return {
    live: idOf(live.number),
    next: coming && beat >= coming.turn[0] ? idOf(live.number + 1) : null,
  };
}

/** What the pads show from the start on. */
export function describeJam(state: JamState, stock: Stock, nowFrame: number): JamView {
  const beat = beatOf(state.tempo, nowFrame);
  const moment = momentAt(state, nowFrame);
  const now: Now = { state, loops: stock, moment, beat };
  const { live, coming } = onStage(state, beat);
  const drop = dropAt(state, beat, moment);
  let rows: readonly HandRow[] | undefined;
  return {
    layers: PAD_LAYERS.map((layer) => layerView(now, layer)),
    places: placesOf(state, stock, live.style, (coming ?? state.next).style),
    next: cardOf(state, stock, moment),
    again: againView(state, moment),
    guest: guestOf(state, beat),
    canCallGuest: canCallGuest(state, stock, moment),
    isAwake: true,
    dropInBars: drop === null ? null : barsIn(drop - beat),
    // Most of the work here, for a grid that is seldom on the screen. So only whoever reads it pays for it, and only once.
    get hand() {
      return (rows ??= PAD_LAYERS.map((layer) => handRow(now, layer)));
    },
    report: stock.report,
  };
}

/** The pads while nothing plays: only what opens can be changed. */
export function describeBeforeStart(state: JamState, stock: Stock): JamView {
  return {
    layers: PAD_LAYERS.map((layer) => ({
      ...{ layer, state: 'out', style: null, song: null },
      ...{ inBeats: null, mine: false },
    })),
    places: placesOf(state, stock, null, state.next.style),
    next: cardOf(state, stock, momentAt(state, 0)),
    again: againView(state, momentAt(state, 0)),
    ...{ guest: null, canCallGuest: false, isAwake: false, dropInBars: null, hand: [] },
    report: stock.report,
  };
}

/** Rounded up, so that a countdown ends with 1. */
const wholeOf = (count: number) => Math.ceil(count - 1e-6);
const barsIn = (beats: number) => wholeOf(beats / BAR_BEATS);

function inBars(what: string, beats: number): string {
  const bars = barsIn(beats);
  return `${what} in ${bars} ${bars === 1 ? 'bar' : 'bars'}`;
}

function secondsBetween({ tempo }: JamState, from: Beat, to: Beat): number {
  return (frameOf(tempo, to) - frameOf(tempo, from)) / SAMPLE_RATE;
}

function bpmAt(state: JamState, beat: Beat): number {
  const whole = Math.floor(beat);
  return 60 / secondsBetween(state, whole, whole + 1);
}

/** The old variation is live up to the end of a turn. What comes after it may only be planned, and is not written yet. */
function onStage({ chapters }: JamState, beat: Beat) {
  const passed = chapters.findLastIndex(({ turn }) => turn[1] <= beat);
  const at = Math.max(0, passed);
  return { live: chapters[at]!, coming: chapters[at + 1] ?? null };
}

/** The line on which everything comes back, while a break leads there or one was tapped. */
function dropAt(state: JamState, now: Beat, { beat }: Moment): Beat | null {
  const tapped = state.asked.find(({ tap }) => tap.type === 'drop');
  // What is heard counts first, or the countdown would be gone before the drop. A break that is tapped in the last beat
  // before a line begins at once, so it is written and no longer asked for.
  const drop = [Math.max(now, tapped?.from ?? now), beat]
    .map((at) => phraseAt(state, at))
    .find(({ kind }) => kind === 'break');
  return drop && now < endOf(drop) ? endOf(drop) : null;
}

const idOf = (number: number) => `jam-${number}`;

const trackOf = (number: number, style: StyleId, songs: readonly string[]): Track => ({
  id: idOf(number),
  title: STYLE[style].name,
  artist: songs.join(', '),
});

function liveView(
  state: JamState,
  live: Chapter,
  coming: Chapter | null,
  isNear: boolean,
  beat: Beat,
): DeckView {
  const { from, phrases, number, style } = live;
  const end = coming?.turn[1] ?? state.next.from;
  const secondsIn = (at: Beat) => Math.max(0, secondsBetween(state, from, at));
  const lengthS = secondsIn(end);
  return {
    track: trackOf(number, style, songsAround(state, beat)),
    ready: true,
    positionS: Math.min(lengthS, secondsIn(beat)),
    beat: beat - from,
    bpm: bpmAt(state, beat),
    beatsPerBar: BAR_BEATS,
    liftBars: phrases.flatMap((phrase) =>
      phrase.kind === 'peak' ? [(phrase.from - from) / BAR_BEATS] : [],
    ),
    lengthS,
    mixWindow:
      isNear && coming
        ? { fromS: secondsIn(coming.turn[0]), toS: secondsIn(coming.turn[1]) }
        : null,
  };
}

/** The variation after this one, which waits for its turn. */
function nextView(
  state: JamState,
  live: Chapter,
  coming: Chapter | null,
  ready: ReadonlySet<SoundId>,
): DeckView {
  const planned = coming ?? state.next;
  const { pack } = state;
  const { hand, style } = planned;
  const end = coming ? state.next.from : undefined;
  const sounds = PARTS.flatMap((part) => soundOf(pack, hand, part) ?? []);
  return {
    track: trackOf(live.number + 1, style, titlesOf(loopsOf(pack, sounds))),
    // What is written down is decoded.
    ready: coming !== null || openingOf(pack, hand).every((id) => ready.has(id)),
    ...{ positionS: 0, beat: null, bpm: null, beatsPerBar: BAR_BEATS },
    liftBars: [],
    lengthS: end === undefined ? 0 : secondsBetween(state, planned.from, end),
    mixWindow: null,
  };
}

function countIn(state: JamState, { from }: Chapter, beat: Beat) {
  return {
    beat: beat - from,
    bpm: bpmAt(state, Math.max(beat, from)),
    positionS: Math.max(0, secondsBetween(state, from, beat)),
  };
}

const loopsOf = ({ loops }: Pack, ids: readonly SoundId[]): readonly Loop[] =>
  ids.flatMap((id) => loops.get(id) ?? []);

function titlesOf(loops: readonly Loop[]): readonly string[] {
  const inOrder = BEST_HEARD.flatMap((layer) => loops.filter((loop) => loop.layer === layer));
  return [...new Set(inOrder.map(({ song }) => song))].slice(0, MOST_NAMED);
}

/** Those that sound, or come within a bar: before many a line there is silence for two beats. */
function songsAround({ pack, clips }: JamState, beat: Beat): readonly string[] {
  const near = clips.filter(({ from, to }) => from <= beat + BAR_BEATS && (to ?? Infinity) > beat);
  return titlesOf(
    loopsOf(
      pack,
      near.map(({ sound }) => sound),
    ),
  );
}

/** What the pads of the layers have to know. */
interface Now {
  readonly state: JamState;
  readonly loops: Loops;
  /** When a tap would count. */
  readonly moment: Moment;
  readonly beat: Beat;
}

/** What sounds in a layer, and what is written down after it. */
function clipsIn({ state, beat }: Now, layer: PadLayer) {
  const own = state.clips
    .filter((clip) => clip.layer === layer && (clip.to ?? Infinity) > beat)
    .toSorted((a, b) => a.from - b.from);
  const sounding = own.find(({ from }) => from <= beat) ?? null;
  return { sounding, following: own.find((clip) => clip !== sounding) ?? null };
}

const isNear = (at: Beat | null, { beat }: Now) => at !== null && at - beat <= NEAR_BEATS;

/** What the listener asked for is announced from the tap on: between two tempos it can take 7 bars. */
const isAnnounced = (now: Now, clip: Clip | null): clip is Clip =>
  clip !== null && (isNear(clip.from, now) || isAsked(now, clip.layer));

/** Tapped in, and not heard yet. */
const isAsked = ({ state, beat }: Now, layer: Clip['layer']) =>
  state.asked.some((each) => each.layer === layer && each.from > beat);

/**
 * The listener took this layer out, or put in the loop that is shown there or about to come. Once their loop had to go, what
 * the DJ plays there is its own choice, and so is a rest.
 */
function isMine(now: Now, layer: PadLayer, shown: SoundId | undefined): boolean {
  const { state, beat } = now;
  const hold = state.holds.find((each) => each.layer === layer && each.until > beat);
  if (!hold) return false;
  return hold.sound === null || isAsked(now, layer) || isKept(hold, { [layer]: shown });
}

function layerView(now: Now, layer: PadLayer): LayerView {
  const { sounding, following } = clipsIn(now, layer);
  const show = (state: PadState, sound?: SoundId, changeAt?: Beat): LayerView => {
    const loop = now.state.pack.loops.get(sound ?? '');
    return {
      ...{ layer, state, style: loop?.style ?? null, song: loop?.song ?? null },
      inBeats: changeAt === undefined ? null : wholeOf(changeAt - now.beat),
      mine: isMine(now, layer, sound),
    };
  };
  if (sounding) {
    const { sound, to } = sounding;
    if (to === null || !isNear(to, now)) return show('in', sound);
    if (!isFollowed(sounding, following)) return show('leaving', sound, to);
    return following!.sound === sound ? show('in', sound) : show('in', sound, following!.from);
  }
  if (isAnnounced(now, following)) return show('coming', following.sound, following.from);
  const awaited = awaitedIn(now, layer);
  if (awaited) return show('loading', awaited);
  return show(isUseful(now, { type: 'layer', layer }) ? 'out' : 'none');
}

/** What a tap has asked for and is still on its way. A bed can come with it, but it is named first itself. */
const awaitedIn = ({ state: { waiting, pack } }: Now, layer: PadLayer): SoundId | undefined =>
  waiting.map(({ sounds }) => sounds[0]!).find((id) => pack.loops.get(id)!.layer === layer);

/** A rest of two beats is no end, and neither is another loop: the layer goes on. */
const isFollowed = ({ to }: Clip, following: Clip | null) =>
  following !== null && to !== null && following.from - to < BAR_BEATS;

/** The DJ itself says whether it would do anything, so a pad never refuses what it would have done. */
const isUseful = ({ state, loops, moment }: Now, tap: Parameters<typeof canBringIn>[1]) =>
  canBringIn(state, tap, loops, moment);

function handRow(now: Now, layer: PadLayer): HandRow {
  const { state, loops, moment } = now;
  const { sounding, following } = clipsIn(now, layer);
  const awaited = awaitedIn(now, layer);
  const stateOf = (loop: Loop): PadState => {
    if (loop.id === sounding?.sound) return layerView(now, layer).state;
    if (loop.id === following?.sound && isAnnounced(now, following)) return 'coming';
    if (loop.id === awaited) return 'loading';
    return isUseful(now, { type: 'loop', sound: loop.id }) ? 'out' : 'none';
  };
  return {
    layer,
    loops: loopsOf(state.pack, loopsFor(state, layer, moment, loops)).map((loop) => ({
      ...{ sound: loop.id, style: loop.style, song: loop.song },
      state: stateOf(loop),
    })),
  };
}

const placesOf = (
  { pack, locked }: JamState,
  { hidesMissing }: Stock,
  here: StyleId | null,
  next: StyleId,
): readonly PlaceView[] =>
  (hidesMissing ? pack.styles : STYLES).map((style) => {
    if (!pack.styles.includes(style)) return { style, state: 'none', isLocked: false };
    const state = style === here ? 'here' : style === next ? 'next' : 'away';
    return { style, state, isLocked: locked.includes(style) };
  });

/** The variation that comes next, with the song of each part and what the listener can do about it. */
function cardOf(state: JamState, stock: Stock, moment: Moment): NextView {
  const { pack, chapters } = state;
  const { style, room, hand, from, tapped } = nextVariation(state, moment.beat);
  const before = playsBefore(state, moment.beat);
  return {
    style,
    state: isOnItsWay(pack, hand, stock) ? 'loading' : 'ready',
    inBars: chapters.length ? barsIn(from - moment.now) : null,
    newBpm: before && before.room !== room ? Math.round(bpmOf(room)) : null,
    parts: PARTS.map((part) => {
      const loop = pack.loops.get(soundOf(pack, hand, part) ?? '');
      return {
        ...{ part, song: loop?.song ?? null, style: loop?.style ?? null },
        canSwap: canSwap(state, part, stock, moment),
      };
    }),
    canGoOn: canBrowse(state, 1, stock, moment),
    canGoBack: canBrowse(state, -1, stock, moment),
    mine: tapped && hand !== stock.standIn,
  };
}

function againView(state: JamState, moment: Moment): AgainView {
  const { rounds, canTap } = againOf(state, moment);
  return { rounds, isMost: rounds === MOST_ROUNDS, canTap };
}

/** Without what it opens with it cannot come. The rest is only waited for while it can still be had. */
function isOnItsWay(pack: Pack, hand: Hand, { holds, atHand }: Stock): boolean {
  const opening = openingOf(pack, hand);
  return soundsOf(pack, hand).some((id) => !holds(id) && (opening.includes(id) || atHand.has(id)));
}

function guestOf(state: JamState, beat: Beat): GuestView | null {
  const loopOf = (sound: SoundId | null | undefined) => {
    const loop = state.pack.loops.get(sound ?? '');
    return loop && { style: loop.style, song: loop.song };
  };
  const isGuestTap = ({ tap }: { readonly tap: Tap }) => tap.type === 'guest';
  // The DJ remembers a tap for a while after it is heard.
  const asked = state.asked.find((each) => isGuestTap(each) && each.from > beat);
  const called = loopOf(state.holds.find(({ layer }) => layer === asked?.layer)?.sound);
  if (asked && called) return { ...called, state: 'coming', inBeats: wholeOf(asked.from - beat) };
  const awaited = loopOf(state.waiting.find(isGuestTap)?.sounds[0]);
  if (awaited) return { ...awaited, state: 'loading' };

  const guest = state.clips
    .filter(({ layer, to }) => liesOver(layer) && (to ?? Infinity) > beat)
    .toSorted((a, b) => a.from - b.from)
    .find(({ sound, from }) => isGuest(state, sound, Math.max(from, beat)));
  const named = loopOf(guest?.sound);
  if (!guest || !named || guest.from - beat > NEAR_BEATS) return null;
  if (guest.from > beat) return { ...named, state: 'coming', inBeats: wholeOf(guest.from - beat) };
  const phrase = phraseAt(state, beat);
  const end = guest.to ?? phrase.from + phrase.beats;
  return { ...named, state: 'in', barsLeft: Math.max(0, barsIn(end - beat)) };
}
