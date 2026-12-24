// Writes the night, phrase by phrase and chapter by chapter, always a little further than what is heard. It uses only
// loops that are decoded, so what is written can be played.
import {
  canBreak,
  canSing,
  drawHinge,
  drawPhrase,
  drawTurn,
  drumsFirst,
  guestOver,
  HALF_BEATS,
  heldIn,
  HINGE_BEATS,
  isSilent,
  settle,
  sincePeak,
  spareBeat,
  type Draft,
  type Order,
  type Scene,
} from './arrange.ts';
import { isAfterHinge, phrasesOf, tailOf } from './course.ts';
import { choiceOf, dealHand, openingOf, soundsOf } from './hand.ts';
import { diceOf, draw, drawLength, nextStyle, temperOf, type Random } from './journey.ts';
import {
  BAR_BEATS,
  LOOP_BEATS,
  STYLE,
  type Effect,
  type PadLayer,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
import { frameOf, type Beat, type Clip } from './score.ts';
import type { Chapter, Hand, Hold, JamState, Line, Phrase, Way } from './state.ts';

/** What the DJ may use. */
export interface Loops {
  /** Decoded. */
  readonly ready: ReadonlySet<SoundId>;
  readonly atHand: ReadonlySet<SoundId>;
}

/** So much is always written, in case a locked phone is slow to ask again. */
const AHEAD_BEATS = 12 * BAR_BEATS;

/** Tells the dice of one place in the night from each other. */
const FOR = { style: 1, hands: 2, length: 3, phrase: 4, way: 5, effect: 6, tap: 7 } as const;
/** The number of taps is part of all dice, so that a tap changes what comes after it, and the same taps give the same. */
export const diceFor = ({ seed, taps }: JamState, what: keyof typeof FOR, place: number): Random =>
  diceOf(seed, taps, FOR[what], place);

export const roomAt = ({ tempo }: Pick<JamState, 'tempo'>, beat: Beat): RoomId =>
  tempo.findLast((each) => each.beat <= beat)!.room;

const isOtherRoom = (a: StyleId, b: StyleId) => STYLE[a].room !== STYLE[b].room;
/** Where the next style begins when the one before it ends here. */
export const beginsAfter = (beat: Beat, now: StyleId, next: StyleId): Beat =>
  beat + (isOtherRoom(now, next) ? HINGE_BEATS : 0);

export const canOpen = ({ pack }: JamState, hand: Hand, sounds: ReadonlySet<SoundId>): boolean =>
  openingOf(pack, hand).every((id) => sounds.has(id));

/** What the DJ sees from here on: tonight so far, and the hand of this style. */
export function sceneFor(
  state: JamState,
  { style, hand }: Pick<Chapter, 'style' | 'hand'>,
  { ready }: Loops,
): Scene {
  const { pack, seed, holds, lines, writtenTo } = state;
  return {
    ...{ pack, style, holds, lines, ready },
    room: roomAt(state, writtenTo),
    temper: temperOf(seed),
    choice: choiceOf(pack, hand, ready),
    phrases: phrasesOf(state),
    at: writtenTo,
  };
}

// ===== One phrase =====

/** Where the loops of a phrase have their first beat, if not with the phrase. */
type Anchors = Pick<Line, 'anchor' | 'beatAnchor'>;

export function addPhrase(
  state: JamState,
  scene: Scene,
  draft: Draft,
  anchors?: Anchors,
): JamState {
  const from = state.writtenTo;
  const { kind, beats, steps, ending } = draft;
  const [, first] = steps[0]!;
  const second = steps.findLast(([beat]) => beat <= HALF_BEATS)![1];
  const halves = beats > HALF_BEATS ? [first, second] : [first];
  const phrase: Phrase = { kind, from, beats, halves, ending };
  const chapters = state.chapters.map((chapter, i) =>
    i === state.chapters.length - 1
      ? { ...chapter, phrases: [...chapter.phrases, phrase] }
      : chapter,
  );
  return {
    ...state,
    chapters,
    lines: [
      ...state.lines,
      ...linesOf(scene, draft, anchors ?? { anchor: from, beatAnchor: from }),
    ],
    writtenTo: from + beats,
  };
}

/** The steps of a phrase, and what happens between them: a voice that has sung enough, and drums that come back. */
function linesOf(scene: Scene, { bed, beats, steps }: Draft, anchors: Anchors): readonly Line[] {
  const { holds } = scene;
  return steps.flatMap(([beat, stack], i) => {
    const from = scene.at + beat;
    const to = scene.at + (steps[i + 1]?.[0] ?? beats);
    const line = { from, stack, bed, ...anchors };
    const endsHere = ({ until }: Hold) => until > from && until < to;
    const holdOn = (layer: PadLayer) =>
      holds.find((hold) => hold.layer === layer && endsHere(hold));

    // The listener took out the last layer.
    const drumsBack = isSilent(stack) ? holdOn('drums')?.until : undefined;
    const drums = spareBeat(scene, 'drums');
    if (drumsBack && drums) return [line, { ...line, from: drumsBack, stack: { drums } }];

    const voiceEnd = heldIn(holds, 'voice', from, stack) ? holdOn('voice')?.until : undefined;
    if (!voiceEnd) return [line];
    const { voice: _, ...others } = stack;
    return [line, { ...line, from: voiceEnd, stack: settle(scene, others, bed, voiceEnd, stack) }];
  });
}

/**
 * The rises and hits from here on, as far as they are decoded. After a tap on another tempo its own ones come only once
 * the first bars are written, so whoever has none is looked at again each time.
 */
export function withEffects(state: JamState, { ready }: Loops, beat: Beat): JamState {
  const isThere = (clip: Clip) =>
    state.clips.some(({ layer, from }) => layer === 'fx' && from === clip.from);
  const missing = state.chapters
    .slice(-LAST_CHAPTERS)
    .flatMap((chapter) => chapter.phrases.flatMap((phrase) => effectOf(state, phrase, ready)))
    .filter((clip) => clip.from >= beat && !isThere(clip));
  return missing.length ? { ...state, clips: [...state.clips, ...missing] } : state;
}
/** No more than these reach into what is still to come. */
const LAST_CHAPTERS = 3;

/**
 * The rise before a drop ends where the hit begins, over the two beats in which the band rests. Between two tempos they do
 * the same, as nothing else goes on there.
 */
function effectOf(
  state: JamState,
  { kind, from, beats }: Phrase,
  ready: ReadonlySet<SoundId>,
): readonly Clip[] {
  const isRise = kind === 'break' || kind === 'hinge';
  const isNewTempo = state.chapters.some(
    (chapter) => chapter.way === 'hinge' && chapter.from === from,
  );
  if (!isRise && kind !== 'peak' && !isNewTempo) return [];
  const room = roomAt(state, from);
  const fits = ({ id, kind: its, ...effect }: Effect) =>
    its === (isRise ? 'rise' : 'hit') &&
    effect.room === room &&
    effect.beats <= beats &&
    ready.has(id);
  const options = [...state.pack.effects.values()].filter(fits);
  const effect = draw(options, () => 1, diceFor(state, 'effect', from));
  if (!effect) return [];
  const start = isRise ? from + beats - effect.beats : from;
  return [{ layer: 'fx', sound: effect.id, from: start, to: start + effect.beats, anchor: start }];
}

// ===== The next style =====

/** A hand for each style that can be played now. The one that plays gets another one. */
export function dealAll(
  state: Pick<JamState, 'pack' | 'nights' | 'chapters' | 'seed' | 'taps'>,
  atHand: ReadonlySet<SoundId>,
  /** The style after the next one, as far as somebody can know it. */
  afterOf: (style: StyleId) => StyleId | null = () => null,
): ReadonlyMap<StyleId, Hand> {
  const { pack, nights, chapters, seed, taps } = state;
  const tonight = new Set(chapters.flatMap(({ hand }) => soundsOf(pack, hand)));
  return new Map(
    pack.styles.flatMap((style, i) => {
      const deal = { pack, style, after: afterOf(style), atHand, nights, tonight };
      const hand = dealHand(deal, diceOf(seed, taps, FOR.hands, chapters.length, i));
      return hand ? [[style, hand]] : [];
    }),
  );
}

/** The first line of 4 bars from here on, counted from the start of a phrase. */
export const lineOfFour = (anchor: Beat, beat: Beat): Beat =>
  anchor + HALF_BEATS * Math.ceil((beat - anchor) / HALF_BEATS);

/** From where to where the screen shows two styles as one mix. */
function turnOf(state: JamState, way: Way): Chapter['turn'] {
  const from = state.writtenTo;
  switch (way) {
    case 'open':
      return [from, from];
    case 'drop':
      // The break before it. After a tap it can be shorter than a phrase.
      return [phrasesOf(state).at(-1)!.from, from];
    case 'cut':
      return [from - BAR_BEATS, from];
    case 'hinge':
      return [from - HINGE_BEATS, from];
    case 'now':
      return [from, from + HALF_BEATS];
    default:
      return [from, from + LOOP_BEATS];
  }
}

/** Another tempo from here on, if the style wants another one than the one that plays. */
function tempoFor({ tempo, writtenTo: beat }: JamState, style: StyleId): JamState['tempo'] {
  const { room } = STYLE[style];
  const before = tempo.filter((each) => each.beat < beat);
  if (!before.length) return tempo;
  if (before.at(-1)!.room === room) return before;
  return [...before, { beat, frame: frameOf(before, beat), room }];
}

/** The next chapter becomes the last one, and what follows it is decided. It has no phrase yet. */
export function openChapter(state: JamState, { atHand }: Loops, way: Way): JamState {
  const { pack, nights, next, writtenTo: from } = state;
  const { style, hand, tapped } = next;
  const number = state.chapters.length;
  const chapter = { number, style, way, from, turn: turnOf(state, way), hand, phrases: [], tapped };
  const chapters = [...state.chapters, chapter];
  const route = chapters.map((each) => each.style);
  const follow = (styles: readonly StyleId[], so: readonly StyleId[]) =>
    nextStyle({ styles, nights, route: so }, diceFor(state, 'style', so.length)) ?? null;
  const places = next.isDealt
    ? state.places
    : dealAll({ ...state, chapters }, atHand, (other) => follow(pack.styles, [...route, other]));
  const following = follow([...places.keys()], route) ?? style;

  // After a tap the first phrase begins on a line of 4 bars, and the drums lead up to it.
  const grid = way === 'now' ? lineOfFour(state.lines.at(-1)!.anchor, from) : from;
  const phrases = drawLength(style, number === 0, diceFor(state, 'length', number));
  const start = grid - (grid > from ? LOOP_BEATS : 0) + phrases * LOOP_BEATS;
  return {
    ...state,
    tempo: tempoFor(state, style),
    chapters,
    places,
    next: {
      style: following,
      from: beginsAfter(start, style, following),
      hand: places.get(following) ?? hand,
      ...{ way: null, tapped: false },
    },
  };
}

/** Opens the next chapter and writes its first phrase. */
export function beginChapter(state: JamState, loops: Loops, way: Way): JamState {
  const opened = openChapter(state, loops, way);
  const [chapter, from] = [opened.chapters.at(-1)!, opened.writtenTo];
  const scene = sceneFor(opened, chapter, loops);
  const random = diceFor(opened, 'phrase', from);
  if (way !== 'now') {
    return addPhrase(opened, scene, drawTurn(scene, way, chapter.tapped, random));
  }
  const { anchor } = opened.lines.at(-1)!;
  const grid = lineOfFour(anchor, from);
  if (grid === from)
    return addPhrase(opened, scene, drawPhrase(scene, { left: 2, kind: 'groove' }, random));
  const draft = drumsFirst(scene, grid - from, random);
  return addPhrase(opened, scene, draft, { anchor, beatAnchor: grid - LOOP_BEATS });
}

/** Two bars in which the old tempo rings out. The next chapter begins right behind them, in its own one. */
function writeHinge(state: JamState, loops: Loops): JamState {
  const scene = sceneFor(state, state.chapters.at(-1)!, loops);
  const { anchor, beatAnchor } = state.lines.at(-1)!;
  const draft = drawHinge(scene, diceFor(state, 'phrase', scene.at));
  return addPhrase(state, scene, draft, { anchor, beatAnchor });
}

/** The style that plays goes on for so many phrases more. If the next one is out of reach, another one takes its place. */
function prolong(state: JamState, { atHand }: Loops, phrases: number): JamState {
  const { style } = state.chapters.at(-1)!;
  const from = state.writtenTo;
  const places = canOpen(state, state.next.hand, atHand) ? state.places : dealAll(state, atHand);
  const isThere = places === state.places;
  const { nights, chapters } = state;
  const route = chapters.map((chapter) => chapter.style);
  const other = isThere
    ? state.next.style
    : nextStyle({ styles: [...places.keys()], nights, route }, diceFor(state, 'style', from));
  const following = other ?? state.next.style;
  return {
    ...state,
    places,
    // Nobody hears the new tempo after all.
    tempo: state.tempo.filter(({ beat }) => beat < from || beat === 0),
    next: {
      style: following,
      from: beginsAfter(from + phrases * LOOP_BEATS, style, following),
      hand: isThere ? state.next.hand : (places.get(following) ?? state.next.hand),
      ...{ way: null, tapped: false },
    },
  };
}

// ===== Which way =====

/** A cut is the hardest way, so it is rare. */
const COMMON_CUT = 0.4;
const CUT_REST_BEATS = 400 * BAR_BEATS;

/** Before the last phrase of a chapter: whether it already has to lead up to a drop or a cut. */
function drawEarlyWay(state: JamState, scene: Scene, random: Random): Way | null {
  const { temper, phrases, at } = scene;
  const last = state.chapters.at(-1)!.way;
  const isAfterBreak = phrases.at(-1)?.kind === 'break';
  const lastCut = state.chapters.findLast(({ way }) => way === 'cut')?.from ?? -Infinity;
  const canDrop = last !== 'drop' && !isAfterBreak && sincePeak(scene) >= 1 && canBreak(scene);
  const canCut = last !== 'cut' && !isAfterBreak && at + LOOP_BEATS - lastCut >= CUT_REST_BEATS;
  const canGuest = last !== 'guest' && isGuestLikely(state, scene);
  const later = (last === 'carry' ? 0 : temper.carry) + (canGuest ? temper.guest : 0);
  const options = [
    ['drop', canDrop ? temper.drop : 0],
    ['cut', canCut ? COMMON_CUT * temper.cut : 0],
    [null, later],
  ] as const;
  return draw(options, ([, chance]) => chance, random)?.[0] ?? null;
}

const isGuestLikely = (state: JamState, scene: Scene): boolean => {
  const choice = choiceOf(scene.pack, state.next.hand, scene.ready);
  return guestOver({ ...scene, style: state.next.style, choice }) !== undefined;
};

/** At the turn itself. Nothing when neither of the two is possible. */
function drawLateWay(state: JamState, loops: Loops): Way | null {
  const scene = sceneFor(state, state.next, loops);
  const last = state.chapters.at(-1)!.way;
  const { carry, guest } = scene.temper;
  const options = [
    ['carry', last === 'carry' ? 0 : carry],
    ['guest', last !== 'guest' && canSing(scene) && guestOver(scene) ? guest : 0],
  ] as const;
  return draw(options, ([, chance]) => chance, diceFor(state, 'way', scene.at))?.[0] ?? null;
}

// ===== Writing on =====

function writeNext(state: JamState, loops: Loops): JamState {
  const { chapters, next, writtenTo } = state;
  const chapter = chapters.at(-1)!;
  const isOther = isOtherRoom(chapter.style, next.style);
  const isHinged = isAfterHinge(state);
  const turnsAt = next.from - (isOther && !isHinged ? HINGE_BEATS : 0);
  const left = Math.round((turnsAt - writtenTo) / LOOP_BEATS);
  // The next style is not decoded yet.
  if (left <= 1 && !canOpen(state, next.hand, loops.ready))
    return writePhrase(prolong(state, loops, 2), loops, 2);
  if (left > 0) return writePhrase(state, loops, left);
  if (isHinged) return beginChapter(state, loops, 'hinge');
  if (isOther) return beginChapter(writeHinge(state, loops), loops, 'hinge');
  const way = next.way ?? drawLateWay(state, loops);
  if (!way) return writePhrase(prolong(state, loops, 1), loops, 1);
  return beginChapter(state, loops, way);
}

function writePhrase(state: JamState, loops: Loops, left: number): JamState {
  const chapter = state.chapters.at(-1)!;
  const scene = sceneFor(state, chapter, loops);
  const random = diceFor(state, 'phrase', scene.at);
  const isOther = isOtherRoom(chapter.style, state.next.style);
  const wanted = afterTurn(chapter);
  const way = left > 1 || isOther ? null : drawEarlyWay(state, scene, random);
  const order: Order = {
    left,
    ...wanted,
    ...(way === 'drop' && { kind: 'break' }),
    ...(way === 'cut' && { ending: 'stop' }),
    // The hinge ends with one.
    ...(isOther && left === 1 && { notEnding: 'throw' }),
  };
  const written = addPhrase(state, scene, drawPhrase(scene, order, random));
  return { ...written, next: { ...state.next, way } };
}

/** What the first phrase of a chapter asks of the second one. */
function afterTurn({ way, phrases }: Chapter): Partial<Order> {
  if (phrases.length !== 1 || phrases[0]!.kind !== 'turn') return {};
  if (way === 'guest') return { kind: 'peak', voiceStays: true };
  return way === 'now' ? { kind: 'groove' } : {};
}

/** Nobody asked for so long that all that was written is over. The band has played on, and that is what is remembered. */
function catchUp(state: JamState, beat: Beat): JamState {
  const { writtenTo: from, next, chapters } = state;
  if (from >= beat) return state;
  const beats = LOOP_BEATS * Math.ceil((beat - from) / LOOP_BEATS);
  const tail = tailOf(state);
  const phrase: Phrase = { kind: 'groove', from, beats, halves: [tail.stack], ending: 'none' };
  const last = chapters.at(-1)!;
  const soonest = beginsAfter(from + beats + LOOP_BEATS, last.style, next.style);
  return {
    ...state,
    chapters: [...chapters.slice(0, -1), { ...last, phrases: [...last.phrases, phrase] }],
    lines: [...state.lines, { ...tail, from }],
    writtenTo: from + beats,
    next: { ...next, from: Math.max(next.from, soonest), way: null },
  };
}

/** Whatever happens at this beat, the next bars are always written down. */
export function writeAhead(state: JamState, loops: Loops, beat: Beat): JamState {
  let written = catchUp(state, beat);
  while (written.writtenTo < beat + AHEAD_BEATS) written = writeNext(written, loops);
  return written;
}
