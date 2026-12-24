// What the screen gets of the live Remixer. A chapter is shown as if it were a song, so everything that knows songs works
// for it as well.
import type { Chapter, Hand, JamState, Wait, Way } from '../core/jam/jam.ts';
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
import type { HandRow, JamReport, JamView, LayerView, PadState, PlaceView } from './jam-view.ts';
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
  { ready, report }: { readonly ready: ReadonlySet<SoundId>; readonly report: JamReport },
  nowFrame: number,
): JamView {
  const beat = beatOf(state.tempo, nowFrame);
  const { live, coming } = onStage(state, beat);
  const { hand } = coming && beat >= coming.from ? coming : live;
  const now: Now = { state, ready, beat, hand };
  const drop = dropAt(state, beat);
  return {
    layers: PAD_LAYERS.map((layer) => layerView(now, layer)),
    places: STYLES.map((style) => ({ style, ...placeOf(state, style, beat) })),
    guest: guestOf(state, [live.style, coming?.style], beat),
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

function phraseAt({ chapters }: JamState, beat: Beat) {
  return chapters.flatMap(({ phrases }) => phrases).findLast(({ from }) => from <= beat);
}

/** The line on which everything comes back, while a break leads there. */
function dropAt(state: JamState, beat: Beat): Beat | null {
  const phrase = phraseAt(state, beat);
  const isBreak = phrase?.kind === 'break' && beat < phrase.from + phrase.beats;
  return isBreak ? phrase.from + phrase.beats : null;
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
    track: trackOf(live.number + 1, planned.style, titlesOf(opening)),
    // What is written down is decoded.
    ready: coming !== null || opening.every(({ id }) => ready.has(id)),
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

/** What a style needs at least to begin. */
function openingOf(pack: Pack, { beds, drums, shakers }: Hand): readonly Loop[] {
  const beat = [...drums.slice(0, 1), ...shakers.slice(0, 1)];
  return [...bedOf(pack, beds[0]), ...beat.flatMap((id) => pack.loops.get(id) ?? [])];
}

/** The bass and the band. A voice can have the same bed. */
const bedOf = ({ loops }: Pack, bed: string): readonly Loop[] =>
  [...loops.values()].filter((loop) => loop.bed === bed && loop.layer !== 'voice');

function titlesOf(loops: readonly Loop[]): readonly string[] {
  const inOrder = BEST_HEARD.flatMap((layer) => loops.filter((loop) => loop.layer === layer));
  return [...new Set(inOrder.map(({ song }) => song))].slice(0, MOST_NAMED);
}

/** Those that sound, or come within a bar: before many a line there is silence for two beats. */
function songsAround({ pack, clips }: JamState, beat: Beat): readonly string[] {
  const near = clips.filter(({ from, to }) => from <= beat + BAR_BEATS && (to ?? Infinity) > beat);
  return titlesOf(near.flatMap(({ sound }) => pack.loops.get(sound) ?? []));
}

/** What the pads of the layers have to know. */
interface Now {
  readonly state: JamState;
  readonly ready: ReadonlySet<SoundId>;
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
  if (following && isNear(following.from, now))
    return show('coming', following.sound, following.from);
  const awaited = awaitedIn(now, layer);
  if (awaited) return show('loading', awaited);
  return show(hasFitting(now, layer) ? 'out' : 'none');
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

/** Only voices and riffs are choosy: they need a bed that they fit. */
function hasFitting(now: Now, layer: PadLayer): boolean {
  const { hand, state } = now;
  const { sounding, following } = clipsIn(now, 'band');
  const bed = state.pack.loops.get((sounding ?? following)?.sound ?? '')?.bed ?? hand.beds[0];
  return soundsIn(now, layer).some((loop) => fitsAny(loop, [bed]));
}

const fitsAny = ({ layer, over }: Loop, beds: readonly string[]) =>
  (layer !== 'voice' && layer !== 'riff') || beds.some((bed) => over.includes(bed));

/** The loops of the hand in one layer. */
function soundsIn({ hand, state: { pack } }: Now, layer: PadLayer): readonly Loop[] {
  if (layer === 'bass' || layer === 'band')
    return hand.beds.flatMap((bed) => bedOf(pack, bed)).filter((loop) => loop.layer === layer);
  const ids = { drums: hand.drums, shakers: hand.shakers, riff: hand.riffs, voice: hand.voices };
  return ids[layer].flatMap((id) => pack.loops.get(id) ?? []);
}

function handRow(now: Now, layer: PadLayer): HandRow {
  const { sounding, following } = clipsIn(now, layer);
  const awaited = awaitedIn(now, layer);
  const stateOf = (loop: Loop): PadState => {
    if (loop.id === sounding?.sound) return layerView(now, layer).state;
    if (loop.id === following?.sound && isNear(following.from, now)) return 'coming';
    if (loop.id === awaited) return 'loading';
    return fitsAny(loop, now.hand.beds) ? 'out' : 'none';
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

function guestOf(
  state: JamState,
  hosts: readonly (StyleId | undefined)[],
  beat: Beat,
): JamView['guest'] {
  const isGuest = ({ layer, from, to, sound }: Clip) =>
    (layer === 'voice' || layer === 'riff') &&
    from <= beat &&
    (to ?? Infinity) > beat &&
    !hosts.includes(state.pack.loops.get(sound)?.style);
  const guest = state.clips.find(isGuest);
  const loop = guest && state.pack.loops.get(guest.sound);
  if (!loop) return null;
  const phrase = phraseAt(state, beat);
  const end = guest.to ?? (phrase ? phrase.from + phrase.beats : beat);
  return { style: loop.style, barsLeft: Math.max(0, barsIn(end - beat)) };
}
