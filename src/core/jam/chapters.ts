// Writes the night, phrase by phrase and chapter by chapter, always a little further than what is heard. It uses only
// loops that are decoded, so what is written can be played.
import { canBreak, canSing, drawPhrase, sincePeak, type Draft, type Order } from './arrange.ts';
import { cutAt, endOf, isAfterHinge, phrasesOf, tailOf } from './course.ts';
import { choiceOf } from './hand.ts';
import { diceFor, draw, drawLength, steadyDiceFor, temperOf, type Random } from './journey.ts';
import {
  BAR_BEATS,
  liesOver,
  LOOP_BEATS,
  type Effect,
  type Home,
  type PadLayer,
  type RoomId,
  type SoundId,
} from './loops.ts';
import { canOpen, dealNext } from './next.ts';
import { frameOf, type Beat, type Clip } from './score.ts';
import {
  BACK,
  HALF_BEATS,
  heldIn,
  isSilent,
  layersIn,
  NOTHING,
  settle,
  spareDrums,
  stackBefore,
  type Scene,
} from './stacks.ts';
import type { Chapter, Hold, JamState, Line, NextChapter, Phrase, Way } from './state.ts';
import { drawHinge, drawTurn, guestOver, HINGE_BEATS } from './ways.ts';

/** What the DJ may use. */
export interface Loops {
  /** Decoded. */
  readonly ready: ReadonlySet<SoundId>;
  readonly atHand: ReadonlySet<SoundId>;
}

/** So much is always written, in case a locked phone is slow to ask again. */
const AHEAD_BEATS = 12 * BAR_BEATS;
/** What the listener changes, and what comes late, needs so long before its line. */
export const NOTICE_BEATS = 2 * BAR_BEATS;

export const roomAt = ({ tempo }: Pick<JamState, 'tempo'>, beat: Beat): RoomId =>
  tempo.findLast((each) => each.beat <= beat)!.room;

export const hingeBeats = (now: Home, next: Home): number =>
  now.room === next.room ? 0 : HINGE_BEATS;
/** Between the last phrase of the last chapter and the next one. */
const hingeAhead = ({ chapters, next }: JamState): number => hingeBeats(chapters.at(-1)!, next);

/** The line on which the last chapter ends. The next one begins there, or behind the hinge. */
export const lineAhead = (state: JamState): Beat => state.next.from - hingeAhead(state);
export const withLine = (state: JamState, line: Beat): JamState => ({
  ...state,
  next: movedTo(state.next, line + hingeAhead(state)),
});
/** With all that is known to follow it. */
const movedTo = (next: NextChapter, from: Beat): NextChapter => {
  const { after } = next;
  return { ...next, from, after: after && movedTo(after, after.from + from - next.from) };
};

/** What the DJ sees from here on: tonight so far, and the hand of this variation. */
export function sceneFor(
  state: JamState,
  { room, hand, from, swapped = [] }: Pick<Chapter, 'room' | 'hand' | 'from' | 'swapped'>,
  { ready }: Loops,
): Scene {
  const { pack, seed, holds, lines, writtenTo } = state;
  return {
    ...{ pack, room, holds, lines, ready, swapped, since: from },
    temper: temperOf(seed),
    choice: choiceOf(pack, hand, ready),
    phrases: phrasesOf(state),
    at: writtenTo,
  };
}

// ===== One phrase =====

/** `anchor`: where the loops have their first beat, if not with the phrase. */
export function addPhrase(
  state: JamState,
  scene: Scene,
  draft: Draft,
  anchor = state.writtenTo,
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
    lines: [...state.lines, ...linesOf(scene, draft, anchor)],
    writtenTo: from + beats,
  };
}

/** The steps of a phrase, and what happens between them: a voice that has sung enough, and drums that come back. */
function linesOf(scene: Scene, { bed, beats, steps }: Draft, anchor: Beat): readonly Line[] {
  const { holds } = scene;
  const drums = spareDrums(scene);
  let isBack = false;
  return steps.flatMap(([beat, stack], i) => {
    const from = scene.at + beat;
    const to = scene.at + (steps[i + 1]?.[0] ?? beats);
    const line = { from, stack, bed, anchor };
    const endsHere = ({ until }: Hold) => until > from && until < to;
    const holdOn = (...layers: readonly PadLayer[]) =>
      holds.find((hold) => layers.includes(hold.layer) && endsHere(hold));

    // The listener took out the last layer. A voice or a riff that would come next cannot carry alone, so the drums go first.
    const isAsked = (layer: PadLayer) => heldIn(holds, layer, from, stack) !== undefined;
    const isBare = layersIn(stack).every((layer) => liesOver(layer) && !isAsked(layer));
    const isEmpty = i === 0 && isSilent(stackBefore(scene));
    const drumsBack = isBare && isEmpty ? holdOn(...BACK)?.until : undefined;
    if (drumsBack && !isSilent(drums)) {
      isBack = true;
      return [
        { ...line, stack: NOTHING },
        { ...line, from: drumsBack, stack: drums },
      ];
    }
    // The rest of the phrase was drawn as if the lead had carried alone until here.
    if (isBack && isBare) return [{ ...line, stack: { ...drums, ...stack } }];

    const voiceEnd = heldIn(holds, 'voice', from, stack) ? holdOn('voice')?.until : undefined;
    if (!voiceEnd) return [line];
    const { voice: _, ...others } = stack;
    return [line, { ...line, from: voiceEnd, stack: settle(scene, others, bed, voiceEnd, stack) }];
  });
}

/** The rises and hits from here on. Some are decoded only later, so whoever has none is looked at again each time. */
export function withEffects(state: JamState, { ready }: Loops, beat: Beat): JamState {
  const isThere = (clip: Clip) =>
    state.clips.some(({ layer, from }) => layer === 'fx' && from === clip.from);
  const missing = state.chapters
    .slice(-LAST_CHAPTERS)
    .flatMap(({ phrases }) => phrases.filter((phrase) => endOf(phrase) > beat))
    .flatMap((phrase) => effectOf(state, phrase, ready))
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

// ===== The next chapter =====

/** From where to where the screen shows two variations as one mix. */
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
    default:
      return [from, from + LOOP_BEATS];
  }
}

/** Another tempo from here on, if the next variation has another one than the one that plays. */
function tempoFor({ tempo, writtenTo: beat }: JamState, { room }: Home): JamState['tempo'] {
  const before = tempo.filter((each) => each.beat < beat);
  if (!before.length) return tempo;
  if (before.at(-1)!.room === room) return before;
  return [...before, { beat, frame: frameOf(before, beat), room }];
}

/** The next chapter becomes the last one, and what follows it is decided. It has no phrase yet. */
export function openChapter(state: JamState, { atHand }: Loops, way: Way): JamState {
  const { writtenTo: from } = state;
  const { after, ...own } = movedTo(state.next, from);
  const number = state.chapters.length;
  const chapter: Chapter = { ...own, number, way, from, turn: turnOf(state, way), phrases: [] };
  const opened = {
    ...state,
    tempo: tempoFor(state, own),
    chapters: [...state.chapters, chapter],
  };
  // When it comes was known too, and maybe the listener wanted it so.
  if (after) return { ...opened, next: { ...after, way: null } };
  const following = dealNext(opened, atHand) ?? own;
  const phrases = drawLength(own.room, number === 0, steadyDiceFor(state, 'length', number));
  return withLine(
    { ...opened, next: { ...following, from, way: null, after: null } },
    from + phrases * LOOP_BEATS,
  );
}

/** Opens the next chapter and writes its first phrase. */
export function beginChapter(state: JamState, loops: Loops, way: Way): JamState {
  const opened = openChapter(state, loops, way);
  const scene = sceneFor(opened, opened.chapters.at(-1)!, loops);
  return addPhrase(opened, scene, drawTurn(scene, way, diceFor(opened, 'phrase', scene.at)));
}

/** Two bars in which the old tempo rings out. The next chapter begins right behind them, in its own one. */
function writeHinge(state: JamState, loops: Loops): JamState {
  const scene = sceneFor(state, state.chapters.at(-1)!, loops);
  const draft = drawHinge(scene, state.next.room, diceFor(state, 'phrase', scene.at));
  return addPhrase(state, scene, draft, state.lines.at(-1)!.anchor);
}

/** The last phrase with another ending. Nobody has heard its last beats yet. */
export function endingWith(state: JamState, ending: Phrase['ending']): JamState {
  const last = state.chapters.at(-1)!;
  const phrases = last.phrases.with(-1, { ...last.phrases.at(-1)!, ending });
  return { ...state, chapters: state.chapters.with(-1, { ...last, phrases }) };
}

// ===== Which way =====

/** A cut is the hardest way, so it is rare: with this rest no hour has more than three, not even in the fastest room. */
const COMMON_CUT = 0.4;
const CUT_REST_BEATS = 800 * BAR_BEATS;
/** Whether the last cut before this beat is so near that no other one may come. */
export const isCutResting = (chapters: readonly Chapter[], beat: Beat): boolean =>
  chapters.some(({ way, from }) => way === 'cut' && from < beat && beat - from < CUT_REST_BEATS);

/** Before the last phrase of a chapter: whether it already has to lead up to a drop or a cut. */
function drawEarlyWay(state: JamState, scene: Scene, random: Random): Way | null {
  const { temper, phrases, at } = scene;
  const last = state.chapters.at(-1)!.way;
  const isAfterStop = phrases.at(-1)?.ending === 'stop';
  const isResting = isCutResting(state.chapters, at + LOOP_BEATS);
  const canDrop = last !== 'drop' && sincePeak(scene) >= 1 && canBreak(scene);
  const canCut = last !== 'cut' && !isAfterStop && !isResting;
  const canGuest = last !== 'guest' && isGuestLikely(state, scene);
  const options = [
    ['drop', canDrop ? temper.drop : 0],
    ['cut', canCut ? COMMON_CUT * temper.cut : 0],
    [null, (last === 'carry' ? 0 : temper.carry) + (canGuest ? temper.guest : 0)],
  ] as const;
  return draw(options, ([, chance]) => chance, random)?.[0] ?? null;
}

const isGuestLikely = (state: JamState, scene: Scene): boolean =>
  guestOver({ ...scene, choice: choiceOf(scene.pack, state.next.hand, scene.ready) }) !== undefined;

/** At the turn itself, if the phrase before does not lead up to one of the others: as it was planned, if that can be. */
function drawLateWay(state: JamState, loops: Loops): Way {
  const scene = sceneFor(state, state.next, loops);
  const last = state.chapters.at(-1)!.way;
  const canGuest = canSing(scene) && guestOver(scene) !== undefined;
  const { way } = state.next;
  if (way === 'carry' || (way === 'guest' && canGuest)) return way;
  const { carry, guest } = scene.temper;
  const options = [
    ['carry', last === 'carry' ? 0 : carry],
    ['guest', last !== 'guest' && canGuest ? guest : 0],
  ] as const;
  // Twice the same way in a row is a habit, but better than two cuts that are near each other.
  const other = isCutResting(state.chapters, scene.at) ? 'carry' : 'cut';
  return draw(options, ([, chance]) => chance, diceFor(state, 'way', scene.at))?.[0] ?? other;
}

function beginNext(state: JamState, loops: Loops): JamState {
  if (isAfterHinge(state)) return beginChapter(state, loops, 'hinge');
  const phrases = phrasesOf(state);
  const { kind, ending } = phrases.at(-1)!;
  if (hingeAhead(state)) {
    // The band has to be there to ring out.
    const ringing = ending === 'stop' ? endingWith(state, 'none') : state;
    return beginChapter(writeHinge(ringing, loops), loops, 'hinge');
  }
  if (kind === 'break') return beginChapter(state, loops, 'drop');
  if (ending === 'stop') return beginChapter(state, loops, 'cut');
  const way = drawLateWay(state, loops);
  if (way !== 'cut') return beginChapter(state, loops, way);
  // Two stops within 8 bars would be heard as a mistake, so then only the drums rest.
  const rest = phrases.at(-2)?.ending === 'stop' ? 'gap' : 'stop';
  return beginChapter(endingWith(state, rest), loops, way);
}

// ===== Writing on =====

/** While the next variation is not decoded, the last one goes on, also past its line. */
function writeNext(before: JamState, loops: Loops): JamState {
  if (isAfterHinge(before)) return afterHinge(withinReach(before, loops), loops);
  const left = Math.round((lineAhead(before) - before.writtenTo) / LOOP_BEATS);
  const state = left > 1 ? before : withinReach(before, loops);
  if (left === 0 && isReady(state, loops)) return beginNext(state, loops);
  return writePhrase(state, loops, Math.max(1, left), left < 1);
}

const isReady = ({ pack, next }: JamState, { ready }: Loops): boolean =>
  canOpen(pack, next.hand, ready);

/** The old tempo has rung out. If the loops of the new one are gone by now, nobody hears it after all. */
function afterHinge(state: JamState, loops: Loops): JamState {
  if (isReady(state, loops)) return beginChapter(state, loops, 'hinge');
  const tempo = state.tempo.filter(({ beat }) => beat < state.writtenTo);
  return writePhrase(withLine({ ...state, tempo }, state.writtenTo), loops, 1, true);
}

/** If the next variation is out of reach, because the Mac is away, another one takes its place. */
function withinReach(state: JamState, { atHand }: Loops): JamState {
  if (canOpen(state.pack, state.next.hand, atHand)) return state;
  const other = dealNext(state, atHand);
  if (!other) return state;
  const line = lineAhead(state);
  return withLine({ ...state, next: { ...other, from: line, way: null, after: null } }, line);
}

/** `isLate`: the next variation was to begin here already. */
function writePhrase(state: JamState, loops: Loops, left: number, isLate: boolean): JamState {
  const chapter = state.chapters.at(-1)!;
  const scene = sceneFor(state, chapter, loops);
  const random = diceFor(state, 'phrase', scene.at);
  const isOther = hingeAhead(state) > 0;
  const { way: planned } = state.next;
  const isOpen = left === 1 && !isLate && !isOther && planned !== 'carry' && planned !== 'guest';
  const way = isOpen && isReady(state, loops) ? drawEarlyWay(state, scene, random) : null;
  const order: Order = {
    left,
    ...afterTurn(chapter),
    ...(way === 'drop' && { kind: 'break' }),
    ...(way === 'cut' && { ending: 'stop' }),
    noBreak: (left === 2 || left === 3) && !isOther && chapter.way === 'carry',
    // The hinge ends with one.
    ...(isOther && left === 1 && { notEnding: 'throw' }),
  };
  const written = addPhrase(state, scene, drawPhrase(scene, order, random));
  return isOpen ? { ...written, next: { ...state.next, way } } : written;
}

/** What the first phrase of a chapter asks of the second one. */
function afterTurn({ way, phrases }: Chapter): Partial<Order> {
  if (phrases.length !== 1 || phrases[0]!.kind !== 'turn') return {};
  if (way === 'guest') return { kind: 'peak', voiceStays: true };
  // Now the bed is exchanged, and that is enough at once.
  return way === 'carry' ? { kind: 'groove' } : {};
}

/** Nobody asked for so long that all that was written is over. The band has played on, and that is what is remembered. */
function catchUp(state: JamState, beat: Beat): JamState {
  const { writtenTo: from, chapters } = state;
  if (from >= beat) return state;
  const beats = LOOP_BEATS * Math.ceil((beat - from) / LOOP_BEATS);
  const tail = tailOf(state);
  const phrase: Phrase = { kind: 'groove', from, beats, halves: [tail.stack], ending: 'none' };
  const last = chapters.at(-1)!;
  const caught = {
    ...state,
    chapters: chapters.with(-1, { ...last, phrases: [...last.phrases, phrase] }),
    lines: [...state.lines, { ...tail, from }],
    writtenTo: from + beats,
    next: { ...state.next, way: null },
  };
  return withLine(caught, Math.max(lineAhead(state), caught.writtenTo + LOOP_BEATS));
}

/**
 * The next variation could not begin on its line, because its loops were late. It comes on the next one that is still far
 * enough away, and what was written instead of it is taken back.
 */
function withArrival(state: JamState, loops: Loops, beat: Beat): JamState {
  const planned = lineAhead(state);
  if (planned >= state.writtenTo || isAfterHinge(state)) return state;
  const late = Math.max(0, beat + NOTICE_BEATS - planned);
  const line = planned + LOOP_BEATS * Math.ceil(late / LOOP_BEATS);
  const moved = line === planned ? state : withLine(state, line);
  return line < state.writtenTo && isReady(state, loops) ? cutAt(moved, line) : moved;
}

/** So long before a hinge there is still time to take it back. */
const LAST_CHANCE_BEATS = BAR_BEATS;

/**
 * A hinge that is about to begin, and behind which the old tempo goes on, because the next variation was swapped and is
 * not there yet. It is taken back, and only then, because files that come in time still find it in its place.
 */
function withoutLostHinge(state: JamState, beat: Beat): JamState {
  const lost = state.chapters
    .at(-1)!
    .phrases.find(
      ({ kind, from }) => kind === 'hinge' && from >= beat && from <= beat + LAST_CHANCE_BEATS,
    );
  if (!lost || endOf(lost) >= state.writtenTo) return state;
  return withLine(cutAt(state, lost.from), lost.from);
}

/** Whatever happens at this beat, the next bars are always written down. */
export function writeAhead(state: JamState, loops: Loops, beat: Beat): JamState {
  let written = withoutLostHinge(withArrival(catchUp(state, beat), loops, beat), beat);
  while (written.writtenTo < beat + AHEAD_BEATS) written = writeNext(written, loops);
  return written;
}
