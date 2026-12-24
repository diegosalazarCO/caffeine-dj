// What the screen gets of the live Remixer. A chapter is shown as if it were a song, so everything that knows songs works
// for it as well.
import { phraseAt } from '../core/jam/course.ts';
import { bedOf, openingOf } from '../core/jam/hand.ts';
import {
  canBringIn,
  momentAt,
  type Chapter,
  type Hand,
  type JamState,
  type Loops,
  type Moment,
  type Tap,
  type Wait,
  type Way,
} from '../core/jam/jam.ts';
import {
  BAR_BEATS,
  PAD_LAYERS,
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
import { asShare } from '../core/lib/share.ts';
import type { PlanStyle } from '../core/plan.ts';
import type { Track } from '../core/ports.ts';
import type {
  GuestView,
  HandRow,
  JamReport,
  JamView,
  LayerView,
  PadState,
  PlaceView,
} from './jam-view.ts';
import { DOING, type DeckView, type SessionView } from './view.ts';

/** A pad counts down from here, and a change of style is announced this long before. */
const NEAR_BEATS = 4 * BAR_BEATS;
/** The songs that are named, by how well they can be recognised. */
const BEST_HEARD: readonly PadLayer[] = ['voice', 'riff', 'band', 'bass', 'drums', 'shakers'];
const MOST_NAMED = 3;

/** The words for each way into the next style are those for the mix of songs that is most like it. */
const LIKE: Readonly<Record<Way, PlanStyle>> = {
  open: 'blend',
  carry: 'blend',
  guest: 'relay',
  now: 'relay',
  drop: 'dropCut',
  cut: 'dropCut',
  hinge: 'echo',
};

export type JamMoment = Pick<
  SessionView,
  'phase' | 'live' | 'next' | 'bpm' | 'locked' | 'mix' | 'message' | 'canMixNext'
>;

/** What plays, for the parts of the screen that know songs. From the start on. */
export function describeJamMoment(
  state: JamState,
  ready: ReadonlySet<SoundId>,
  nowFrame: number,
): JamMoment {
  const beat = beatOf(state.tempo, nowFrame);
  const { live, coming } = onStage(state, beat);
  const near = coming && beat >= coming.turn[0] - NEAR_BEATS ? coming : null;
  const phase = !near ? 'CRUISING' : beat < near.turn[0] ? 'PHASE_LOCKING' : 'TRANSITIONING';
  const next = nextView(state, live, coming, ready);
  const drop = dropAt(state, beat);
  const announced = () => {
    if (phase === 'TRANSITIONING') return DOING[LIKE[near!.way]];
    if (near) return inBars(STYLE[near.style].name, near.turn[0] - beat);
    return drop === null ? null : inBars('Drop', drop - beat);
  };
  return {
    phase,
    live: liveView(state, live, coming, near !== null, beat),
    next: near ? { ...next, ...countIn(state, near, beat) } : next,
    bpm: bpmAt(state, beat),
    locked: phase === 'TRANSITIONING' && STYLE[live.style].room === STYLE[near!.style].room,
    mix: near && {
      share: asShare((beat - near.turn[0]) / (near.turn[1] - near.turn[0])),
      lengthS: secondsBetween(state, ...near.turn),
    },
    message: announced(),
    canMixNext: phase === 'CRUISING' && next.ready,
  };
}

/** The chapter that plays, and the one that is being mixed in, by the ids of their tracks. */
export function stylesHeard(state: JamState, nowFrame: number) {
  const beat = beatOf(state.tempo, nowFrame);
  const { live, coming } = onStage(state, beat);
  return {
    live: idOf(live.number),
    next: coming && beat >= coming.turn[0] ? idOf(live.number + 1) : null,
  };
}

/** What the pads show from the start on. */
export function describeJam(
  state: JamState,
  { report, ...loops }: Loops & { readonly report: JamReport },
  nowFrame: number,
): JamView {
  const beat = beatOf(state.tempo, nowFrame);
  const { live, coming } = onStage(state, beat);
  const { hand } = coming && beat >= coming.from ? coming : live;
  const now: Now = { state, loops, moment: momentAt(state, nowFrame), beat, hand };
  const drop = dropAt(state, beat);
  return {
    layers: PAD_LAYERS.map((layer) => layerView(now, layer)),
    places: STYLES.map((style) => ({ style, ...placeOf(state, style, beat) })),
    guest: guestOf(state, beat),
    dropInBars: drop === null ? null : barsIn(drop - beat),
    hand: PAD_LAYERS.map((layer) => handRow(now, layer)),
    report,
  };
}

/** The pads while nothing plays: only the styles can be tapped. */
export function describeBeforeStart(
  pack: Pack,
  picked: StyleId | null,
  report: JamReport,
): JamView {
  const placeOf = (style: StyleId): PlaceView['state'] =>
    !pack.styles.includes(style) ? 'none' : style === picked ? 'coming' : 'away';
  return {
    layers: PAD_LAYERS.map((layer) => ({
      ...{ layer, state: 'out', style: null, song: null },
      ...{ inBeats: null, mine: false },
    })),
    places: STYLES.map((style) => ({ style, state: placeOf(style), mine: style === picked })),
    ...{ guest: null, dropInBars: null, hand: [], report },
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

/** The old style is live up to the end of a turn. What comes after it may only be planned, and is not written yet. */
function onStage({ chapters }: JamState, beat: Beat) {
  const passed = chapters.findLastIndex(({ turn }) => turn[1] <= beat);
  const at = Math.max(0, passed);
  return { live: chapters[at]!, coming: chapters[at + 1] ?? null };
}

/** The line on which everything comes back, while a break leads there or one was tapped. */
function dropAt(state: JamState, beat: Beat): Beat | null {
  const tapped = state.asked.find(({ tap }) => tap.type === 'drop');
  const { kind, from, beats } = phraseAt(state, Math.max(beat, tapped?.from ?? beat));
  return kind === 'break' && beat < from + beats ? from + beats : null;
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

/** The style after this one, which waits for its turn. */
function nextView(
  state: JamState,
  live: Chapter,
  coming: Chapter | null,
  ready: ReadonlySet<SoundId>,
): DeckView {
  const planned = coming ?? state.next;
  const opening = openingOf(state.pack, planned.hand);
  const end = coming ? state.next.from : undefined;
  return {
    track: trackOf(live.number + 1, planned.style, titlesOf(loopsFor(state.pack, opening))),
    // What is written down is decoded.
    ready: coming !== null || opening.every((id) => ready.has(id)),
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

const loopsFor = ({ loops }: Pack, ids: readonly SoundId[]): readonly Loop[] =>
  ids.flatMap((id) => loops.get(id) ?? []);

function titlesOf(loops: readonly Loop[]): readonly string[] {
  const inOrder = BEST_HEARD.flatMap((layer) => loops.filter((loop) => loop.layer === layer));
  return [...new Set(inOrder.map(({ song }) => song))].slice(0, MOST_NAMED);
}

/** Those that sound, or come within a bar: before many a line there is silence for two beats. */
function songsAround({ pack, clips }: JamState, beat: Beat): readonly string[] {
  const near = clips.filter(({ from, to }) => from <= beat + BAR_BEATS && (to ?? Infinity) > beat);
  return titlesOf(
    loopsFor(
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
  /** Of the chapter in which a tap would count. */
  readonly hand: Hand;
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
  clip !== null &&
  (isNear(clip.from, now) ||
    now.state.asked.some(({ layer, from }) => layer === clip.layer && from > now.beat));

function holdOn({ state, beat }: Now, layer: PadLayer) {
  return state.holds.find((hold) => hold.layer === layer && hold.until > beat);
}

function layerView(now: Now, layer: PadLayer): LayerView {
  const { sounding, following } = clipsIn(now, layer);
  const hold = holdOn(now, layer);
  const show = (state: PadState, sound?: SoundId, changeAt?: Beat): LayerView => {
    const loop = now.state.pack.loops.get(sound ?? '');
    return {
      ...{ layer, state, style: loop?.style ?? null, song: loop?.song ?? null },
      inBeats: changeAt === undefined ? null : wholeOf(changeAt - now.beat),
      mine: hold !== undefined,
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

/** What a tap has asked for and is still on its way. */
function awaitedIn({ state: { waiting, pack } }: Now, layer: PadLayer): SoundId | undefined {
  const isFor = ({ tap }: Wait) =>
    (tap.type === 'layer' && tap.layer === layer) ||
    (tap.type === 'loop' && pack.loops.get(tap.sound)?.layer === layer) ||
    (tap.type === 'guest' && layer === 'voice');
  return waiting.find(isFor)?.sounds[0];
}

/** A rest of two beats is no end, and neither is another loop: the layer goes on. */
const isFollowed = ({ to }: Clip, following: Clip | null) =>
  following !== null && to !== null && following.from - to < BAR_BEATS;

/** The DJ itself says whether it would do anything, so a pad never refuses what it would have done. */
const isUseful = ({ state, loops, moment }: Now, tap: Parameters<typeof canBringIn>[1]) =>
  canBringIn(state, tap, loops, moment);

/** The loops of the hand in one layer. */
function soundsIn({ hand, state: { pack } }: Now, layer: PadLayer): readonly Loop[] {
  if (layer === 'bass' || layer === 'band') {
    // With few loops at hand, both beds can be the same.
    const beds = [...new Set(hand.beds)];
    return loopsFor(
      pack,
      beds.map((bed) => bedOf(pack, bed)[layer]),
    );
  }
  const ids = { drums: hand.drums, shakers: hand.shakers, riff: hand.riffs, voice: hand.voices };
  return loopsFor(pack, ids[layer]);
}

function handRow(now: Now, layer: PadLayer): HandRow {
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
    loops: soundsIn(now, layer).map((loop) => ({
      ...{ sound: loop.id, style: loop.style, song: loop.song },
      state: stateOf(loop),
    })),
  };
}

function placeOf(state: JamState, style: StyleId, beat: Beat): Omit<PlaceView, 'style'> {
  const is = (what: PlaceView['state'], mine = false) => ({ state: what, mine });
  if (!state.pack.styles.includes(style)) return is('none');
  const isAwaited = state.waiting.some(({ tap }) => tap.type === 'style' && tap.style === style);
  if (isAwaited) return is('loading', true);
  const { live, coming } = onStage(state, beat);
  if (coming?.style === style) {
    const isNear = beat >= coming.turn[0] - NEAR_BEATS;
    return is(coming.tapped || isNear ? 'coming' : 'next', coming.tapped);
  }
  if (live.style === style) return is('here');
  if (coming || state.next.style !== style) return is('away');
  const { tapped } = state.next;
  return is(tapped ? 'coming' : 'next', tapped);
}

function guestOf(state: JamState, beat: Beat): GuestView | null {
  const styleOf = (sound: SoundId | null | undefined) => state.pack.loops.get(sound ?? '')?.style;
  const isGuestTap = ({ tap }: { readonly tap: Tap }) => tap.type === 'guest';
  // The DJ remembers a tap for a while after it is heard.
  const asked = state.asked.find((each) => isGuestTap(each) && each.from > beat);
  const called = styleOf(state.holds.find(({ layer }) => layer === asked?.layer)?.sound);
  if (asked && called)
    return { style: called, state: 'coming', inBeats: wholeOf(asked.from - beat) };
  const awaited = styleOf(state.waiting.find(isGuestTap)?.sounds[0]);
  if (awaited) return { style: awaited, state: 'loading' };

  /** The styles that are at home there: a style that comes in is no guest of the one before it. */
  const isStrange = (sound: SoundId, at: Beat) => {
    const { live, coming } = onStage(state, at);
    const hosts = [live.style, coming && at >= coming.from ? coming.style : null];
    return !hosts.includes(styleOf(sound) ?? null);
  };
  const guest = state.clips
    .filter(({ layer, to }) => (layer === 'voice' || layer === 'riff') && (to ?? Infinity) > beat)
    .toSorted((a, b) => a.from - b.from)
    .find(({ sound, from }) => isStrange(sound, Math.max(from, beat)));
  const style = styleOf(guest?.sound);
  if (!guest || !style || guest.from - beat > NEAR_BEATS) return null;
  if (guest.from > beat) return { style, state: 'coming', inBeats: wholeOf(guest.from - beat) };
  const phrase = phraseAt(state, beat);
  const end = guest.to ?? phrase.from + phrase.beats;
  return { style, state: 'in', barsLeft: Math.max(0, barsIn(end - beat)) };
}
