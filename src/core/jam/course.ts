// What has been written down for tonight: where which line, phrase and chapter lies, how a tap takes back what nobody has
// heard yet, and how lines become the clips that the player gets.
import { isSame } from '../lib/same.ts';
import { BAR_BEATS, beatsOf, isDrum, PAD_LAYERS, ROOMS, type PadLayer } from './loops.ts';
import {
  GESTURES_AHEAD_BEATS,
  type Beat,
  type Clip,
  type Gesture,
  type Score,
  type Stretch,
} from './score.ts';
import { heldIn, isSilent, layersIn } from './stacks.ts';
import type { Chapter, Ending, JamState, Line, NextChapter, Phrase, Stack } from './state.ts';
import { touchOf, type TouchStyle } from '../touches.ts';
import { HINGE_BEATS } from './ways.ts';

/** When something happens. */
export interface Moment {
  /** The audio clock in beats, with its fraction. */
  readonly now: Beat;
  /** The first whole beat that can still be changed, and the first bar line. */
  readonly beat: Beat;
  readonly bar: Beat;
}

export const phrasesOf = ({ chapters }: Pick<JamState, 'chapters'>): readonly Phrase[] =>
  chapters.flatMap(({ phrases }) => phrases);

export const endOf = ({ from, beats }: Phrase): Beat => from + beats;

/** The last one that has begun, or the very first. */
const at = <T extends { readonly from: Beat }>(all: readonly T[], beat: Beat): T =>
  all.findLast(({ from }) => from <= beat) ?? all[0]!;
export const lineAt = ({ lines }: Pick<JamState, 'lines'>, beat: Beat): Line => at(lines, beat);
/** The screen asks ten times a second, so this looks into one chapter and not through the whole evening. */
export function phraseAt({ chapters }: Pick<JamState, 'chapters'>, beat: Beat): Phrase {
  const isBegun = ({ phrases }: Chapter) => phrases.length > 0 && phrases[0]!.from <= beat;
  return at((chapters.findLast(isBegun) ?? chapters[0]!).phrases, beat);
}
export const chapterAt = ({ chapters }: JamState, beat: Beat): Chapter => at(chapters, beat);

/** The next tempo has begun exactly here, and nothing is written in it yet. */
export function isAfterHinge(state: JamState): boolean {
  const last = phrasesOf(state).at(-1);
  return last?.kind === 'hinge' && last.beats === HINGE_BEATS;
}

/** Forgets everything from this beat on. A chapter that has not begun is the next one again, and is to come as before. */
export function cutAt(state: JamState, beat: Beat): JamState {
  const isGone = ({ from }: Chapter) => from >= beat;
  const cut = (phrase: Phrase): Phrase =>
    endOf(phrase) > beat ? { ...phrase, beats: beat - phrase.from, ending: 'none' } : phrase;
  const chapters = state.chapters
    .filter((chapter) => !isGone(chapter))
    .map((chapter) => {
      if (endOf(chapter.phrases.at(-1)!) <= beat) return chapter;
      const phrases = chapter.phrases.filter(({ from }) => from < beat).map(cut);
      return { ...chapter, phrases };
    });
  const kept = { ...state, chapters, writtenTo: beat };
  const isBegun = isAfterHinge(kept);
  return {
    ...kept,
    next: nextAfter(state.chapters.filter(isGone), state.next),
    tempo: state.tempo.filter((each) => each.beat < beat || (each.beat === beat && isBegun)),
    lines: state.lines.filter(({ from }) => from < beat),
    clips: endedAt(state.clips, beat),
  };
}

/** The first of the chapters that are taken back. What was to follow it, and when, is not forgotten. */
const nextAfter = (gone: readonly Chapter[], next: NextChapter): NextChapter =>
  gone.reduceRight<NextChapter>((after, { number: _, turn: __, phrases: ___, ...own }) => {
    return { ...own, after };
  }, next);

/** What began before the beat, up to there. */
const endedAt = (clips: readonly Clip[], beat: Beat): readonly Clip[] =>
  clips
    .filter(({ from }) => from < beat)
    .map((clip) => (clip.to === null || clip.to > beat ? { ...clip, to: beat } : clip));

/** Another stack from this beat on. The lines behind it are changed as well. */
export function changeFrom(
  { lines }: Pick<JamState, 'lines'>,
  beat: Beat,
  change: (line: Line) => Line,
): readonly Line[] {
  const now = lineAt({ lines }, beat);
  const before = lines.filter(({ from }) => from < beat);
  const after = lines.filter(({ from }) => from > beat);
  return [...before, ...[{ ...now, from: beat }, ...after].map(change)];
}

// ===== From lines to clips =====

interface Rest {
  readonly layers: readonly PadLayer[];
  /** For so long, up to the end of the phrase. */
  readonly beats: number;
}
const isNot = (stays: PadLayer) => (layer: PadLayer) => layer !== stays;
const DRUMS = PAD_LAYERS.filter(isDrum);
const RESTS: Readonly<Partial<Record<Ending, Rest>>> = {
  gap: { layers: DRUMS, beats: 2 },
  stop: { layers: PAD_LAYERS.filter(isNot('voice')), beats: 2 },
  lift: { layers: ['kick'], beats: BAR_BEATS },
  hats: { layers: [...DRUMS.filter(isNot('hats')), 'bass'], beats: BAR_BEATS },
};
/** From where on something rests. */
export const restFrom = (phrase: Phrase): Beat =>
  endOf(phrase) - (RESTS[phrase.ending]?.beats ?? 0);

/** What is left of a stack at the end of a phrase. */
function restOf({ holds: all, asked }: JamState, phrase: Phrase, stack: Stack): Stack {
  const { layers = [], beats = 0 } = RESTS[phrase.ending] ?? {};
  const end = endOf(phrase);
  // What the listener put in does not rest, once it is in.
  const isDue = (layer: PadLayer) => asked.some((each) => each.layer === layer && each.from >= end);
  const holds = all.filter(({ layer }) => !isDue(layer));
  const isResting = (layer: PadLayer) =>
    layers.includes(layer) && !heldIn(holds, layer, end - beats, stack);
  const others: Stack = Object.fromEntries(
    PAD_LAYERS.flatMap((layer) => {
      const sound = isResting(layer) ? undefined : stack[layer];
      return sound ? [[layer, sound]] : [];
    }),
  );
  // Two beats without any sound are only meant in a stop, and in a whole bar one layer alone would be a hole.
  const least = phrase.ending === 'stop' ? 0 : beats < BAR_BEATS ? 1 : 2;
  return layersIn(others).length < least ? stack : others;
}

/** What is heard of the line at this beat. */
export function soundingAt(state: JamState, beat: Beat): Stack {
  const { stack } = lineAt(state, beat);
  const phrase = phraseAt(state, beat);
  return beat < restFrom(phrase) ? stack : restOf(state, phrase, stack);
}

interface Piece extends Omit<Line, 'bed'> {
  readonly to: Beat | null;
}

/** What goes on after all that is written, in case nobody writes any more. A voice does not sing for ever. */
export function tailOf({ lines }: JamState): Line {
  const last = lines.at(-1)!;
  const { voice: _, ...others } = last.stack;
  return isSilent(others) ? last : { ...last, stack: others };
}

function piecesFrom(state: JamState, start: Beat): readonly Piece[] {
  const { lines, writtenTo } = state;
  const rests = phrasesOf(state).filter(
    (phrase) => endOf(phrase) > start && RESTS[phrase.ending] !== undefined,
  );
  const written = lines.flatMap((line, i): readonly Piece[] => {
    const [from, to] = [Math.max(line.from, start), lines[i + 1]?.from ?? writtenTo];
    if (to <= from) return [];
    const rest = rests.find((phrase) => phrase.from < to && endOf(phrase) >= to);
    if (!rest || restFrom(rest) >= to) return [{ ...line, from, to }];
    const middle = Math.max(from, restFrom(rest));
    return [
      ...(from < middle ? [{ ...line, from, to: middle }] : []),
      { ...line, from: middle, to, stack: restOf(state, rest, line.stack) },
    ];
  });
  return [...written, { ...tailOf(state), from: Math.max(start, writtenTo), to: null }];
}

/** All clips of the layers with a pad, written anew from this beat on. What sounds there and goes on stays the same clip. */
export function writeClips(state: JamState, start: Beat): readonly Clip[] {
  const clips = [
    ...endedAt(
      state.clips.filter(({ layer }) => layer !== 'fx'),
      start,
    ),
  ];
  for (const { from, to, stack, anchor } of piecesFrom(state, start))
    for (const layer of PAD_LAYERS) {
      const sound = stack[layer];
      if (!sound) continue;
      const i = clips.findLastIndex((clip) => clip.layer === layer);
      const last = clips[i];
      const goesOn =
        last?.sound === sound && last.to === from && (anchor - last.anchor) % beatsOf(layer) === 0;
      if (goesOn) clips[i] = { ...last, to };
      else clips.push({ layer, sound, from, to, anchor });
    }
  return [...clips, ...state.clips.filter(({ layer }) => layer === 'fx')];
}

// ===== What is sent =====

function gestureOf(style: TouchStyle, start: Beat, stretch: Stretch): Gesture {
  const { beats, lanes } = touchOf(style, { beatsPerBar: 4, feel: ROOMS[stretch.room].feel });
  return { at: start, beats, lanes };
}

/** What the DJ does with the whole band, as it follows from the phrases. */
function plannedGestures(state: JamState, start: Beat): readonly Gesture[] {
  return phrasesOf(state).flatMap((phrase) => {
    const [{ kind, ending, from }, end] = [phrase, endOf(phrase)];
    if (end <= start) return [];
    const stretch = state.tempo.findLast(({ beat }) => beat <= from)!;
    return [
      ...(kind === 'hinge' && phrase.beats === HINGE_BEATS
        ? [gestureOf('riser', from, stretch)]
        : []),
      ...(ending === 'throw' ? [gestureOf('throw', end - 1, stretch)] : []),
      ...(ending === 'stutter' ? [gestureOf('stutter', end - 2, stretch)] : []),
    ];
  });
}

/** Two of them may not move the same lane at once. */
function isInTheWay(a: Gesture, b: Gesture): boolean {
  const isAtOnce = a.at < b.at + b.beats && b.at < a.at + a.beats;
  return isAtOnce && Object.keys(a.lanes).some((lane) => lane in b.lanes);
}

/** Those that have to be sent now, with those that were sent and are not over. One that has begun cannot be taken back. */
export function gesturesFrom(state: JamState, start: Beat): readonly Gesture[] {
  const planned = plannedGestures(state, start);
  const isMeant = (gesture: Gesture) =>
    gesture.at < start || planned.some((each) => isSame(each, gesture));
  const sent = state.gestures.filter(
    (gesture) => gesture.at + gesture.beats > start && isMeant(gesture),
  );
  const due = planned.filter(
    (gesture) =>
      gesture.at >= start &&
      gesture.at < start + GESTURES_AHEAD_BEATS &&
      !sent.some((other) => isInTheWay(gesture, other)),
  );
  return [...sent, ...due];
}

export function scoreFrom({ tempo, clips, gestures }: JamState, from: Beat): Score {
  const first = tempo.findIndex(({ beat }) => beat >= from);
  return {
    from,
    tempo: tempo.slice(Math.max(0, (first < 0 ? tempo.length : first) - 1)),
    clips: clips.filter(({ to }) => to === null || to > from),
    gestures: gestures.filter(({ at: start, beats }) => start + beats > from),
  };
}
