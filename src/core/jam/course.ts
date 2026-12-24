// What has been written down for tonight: where which line, phrase and chapter lies, how a tap takes back what nobody has
// heard yet, and how lines become the clips that the player gets.
import { isSame } from '../lib/same.ts';
import { heldIn, HINGE_BEATS, isSilent } from './arrange.ts';
import { LOOP_BEATS, PAD_LAYERS, ROOMS, type PadLayer } from './loops.ts';
import {
  GESTURES_AHEAD_BEATS,
  type Beat,
  type Clip,
  type Gesture,
  type Score,
  type Stretch,
} from './score.ts';
import type { Chapter, Ending, JamState, Line, Phrase, Stack } from './state.ts';
import { touchOf, type TouchStyle } from '../touches.ts';

export const phrasesOf = ({ chapters }: Pick<JamState, 'chapters'>): readonly Phrase[] =>
  chapters.flatMap(({ phrases }) => phrases);

export const endOf = ({ from, beats }: Phrase): Beat => from + beats;

/** The last one that has begun, or the very first. */
const at = <T extends { readonly from: Beat }>(all: readonly T[], beat: Beat): T =>
  all.findLast(({ from }) => from <= beat) ?? all[0]!;
export const lineAt = ({ lines }: Pick<JamState, 'lines'>, beat: Beat): Line => at(lines, beat);
export const phraseAt = (state: JamState, beat: Beat): Phrase => at(phrasesOf(state), beat);
export const chapterAt = ({ chapters }: JamState, beat: Beat): Chapter => at(chapters, beat);

/** The next tempo has begun exactly here, and nothing is written in it yet. */
export function isAfterHinge(state: JamState): boolean {
  const last = phrasesOf(state).at(-1);
  return last?.kind === 'hinge' && last.beats === HINGE_BEATS;
}

/**
 * Forgets everything from this beat on. A chapter that has not begun is the next one again, and if what was heard already
 * leads up to it, it still comes in the same way.
 */
export function cutAt(state: JamState, beat: Beat): JamState {
  const gone = state.chapters.find(({ from }) => from >= beat);
  const cut = (phrase: Phrase): Phrase =>
    endOf(phrase) > beat ? { ...phrase, beats: beat - phrase.from, ending: 'none' } : phrase;
  const chapters = state.chapters
    .filter(({ from }) => from < beat)
    .map((chapter) => {
      if (endOf(chapter.phrases.at(-1)!) <= beat) return chapter;
      const phrases = chapter.phrases.filter(({ from }) => from < beat).map(cut);
      return { ...chapter, phrases };
    });
  const kept = { ...state, chapters, writtenTo: beat };
  const isBegun = isAfterHinge(kept);
  const isOnItsWay = gone && gone.from === beat && gone.way !== 'carry' && gone.way !== 'guest';
  return {
    ...kept,
    next: gone
      ? {
          ...{ style: gone.style, from: gone.from, hand: gone.hand, tapped: gone.tapped },
          way: isOnItsWay ? gone.way : null,
          isDealt: gone === state.chapters.at(-1),
        }
      : state.next,
    tempo: state.tempo.filter((each) => each.beat < beat || (each.beat === beat && isBegun)),
    lines: state.lines.filter(({ from }) => from < beat),
    clips: endedAt(state.clips, beat),
  };
}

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

/** For the last beats of a phrase these layers rest. */
const RESTS: Readonly<Partial<Record<Ending, readonly PadLayer[]>>> = {
  gap: ['drums', 'shakers'],
  stop: PAD_LAYERS.filter((layer) => layer !== 'voice'),
};
const REST_BEATS = 2;

/** What is left of a stack in the last beats of a phrase. */
function restOf({ holds: all, asked }: JamState, phrase: Phrase, stack: Stack): Stack {
  const end = endOf(phrase);
  const at = end - REST_BEATS;
  // What the listener put in does not rest, once it is in.
  const isDue = (layer: PadLayer) => asked.some((each) => each.layer === layer && each.from >= end);
  const holds = all.filter(({ layer }) => !isDue(layer));
  const isResting = (layer: PadLayer) =>
    RESTS[phrase.ending]?.includes(layer) && !heldIn(holds, layer, at, stack);
  const others = Object.fromEntries(
    PAD_LAYERS.flatMap((layer) => {
      const sound = isResting(layer) ? undefined : stack[layer];
      return sound ? [[layer, sound]] : [];
    }),
  ) as Stack;
  // Two beats without any sound are only meant in a stop.
  return phrase.ending === 'gap' && isSilent(others) ? stack : others;
}

/** What is heard of the line at this beat. */
export function soundingAt(state: JamState, beat: Beat): Stack {
  const { stack } = lineAt(state, beat);
  const phrase = phraseAt(state, beat);
  return beat < endOf(phrase) - REST_BEATS ? stack : restOf(state, phrase, stack);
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
    const restFrom = rest ? endOf(rest) - REST_BEATS : Infinity;
    if (!rest || restFrom >= to) return [{ ...line, from, to }];
    const middle = Math.max(from, restFrom);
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
  for (const { from, to, stack, anchor, beatAnchor } of piecesFrom(state, start))
    for (const layer of PAD_LAYERS) {
      const sound = stack[layer];
      if (!sound) continue;
      const own = layer === 'drums' || layer === 'shakers' ? beatAnchor : anchor;
      const i = clips.findLastIndex((clip) => clip.layer === layer);
      const last = clips[i];
      const goesOn =
        last?.sound === sound && last.to === from && (own - last.anchor) % LOOP_BEATS === 0;
      if (goesOn) clips[i] = { ...last, to };
      else clips.push({ layer, sound, from, to, anchor: own });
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
    gestures,
  };
}
