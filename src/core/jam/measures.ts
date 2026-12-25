// The numbers by which the DJ of the loops is judged, over many simulated nights: whether they differ, whether they are
// monotonous, and whether they are smooth. For the tests and for `score-jam`. The app never imports this. None of it says
// that something sounds good.
import { mean, quantile, roundTo } from '../lib/stats.ts';
import { isCutResting } from './chapters.ts';
import { endOf } from './course.ts';
import { FakeEvening, type Out } from './fake-evening.ts';
import { baseOf, fitsOver, songsIn } from './hand.ts';
import {
  nightOf,
  type Chapter,
  type JamOptions,
  type Phrase,
  type Stack,
  type Variation,
} from './jam.ts';
import { genresOf } from './journey.ts';
import {
  BAR_BEATS,
  beatsOf,
  bpmOf,
  isOneHome,
  LOOP_BEATS,
  PAD_LAYERS,
  ROOM_IDS,
  SAMPLE_RATE,
  STYLE,
  type Layer,
  type Loop,
  type Pack,
  type PadLayer,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
import { frameOf, type Beat, type Clip, type Score, type Stretch } from './score.ts';
import type { Night as LastNight } from './ports.ts';
import { carries, changesBetween, drumsIn, isEchoing, isSameStack, layersIn } from './stacks.ts';

/** What a listener would have heard, put together from the scores alone. */
export interface Heard {
  readonly clips: readonly Clip[];
  readonly tempo: readonly Stretch[];
}

export function heardIn(scores: readonly Score[]): Heard {
  let [clips, tempo]: [Clip[], Stretch[]] = [[], []];
  const nameOf = ({ layer, sound, from, anchor }: Clip) => `${layer} ${sound} ${from} ${anchor}`;
  for (const score of scores) {
    const isNew = ({ to }: Clip) => to === null || to > score.from;
    const names = new Set(score.clips.map(nameOf));
    clips = clips.flatMap((clip) => {
      if (!isNew(clip)) return [clip];
      return clip.from < score.from && !names.has(nameOf(clip))
        ? [{ ...clip, to: score.from }]
        : [];
    });
    clips.push(...score.clips);
    tempo = [...tempo.filter(({ beat }) => beat < score.tempo[0]!.beat), ...score.tempo];
  }
  return { clips, tempo };
}

type Sounding = Partial<Record<Layer, Clip>>;
/** By beat. The last row holds for everything after it. */
const tables = new WeakMap<Heard, readonly Sounding[]>();
function tableOf(heard: Heard): readonly Sounding[] {
  const known = tables.get(heard);
  if (known) return known;
  const last = heard.clips.reduce((end, { from, to }) => Math.max(end, to ?? from), 0);
  const table = Array.from({ length: last + 1 }, (): Sounding => ({}));
  for (const clip of heard.clips)
    for (let beat = clip.from; beat < (clip.to ?? table.length); beat++)
      table[beat]![clip.layer] ??= clip;
  tables.set(heard, table);
  return table;
}

/** What sounds at a whole beat. */
export function heardAt(heard: Heard, beat: Beat): Readonly<Sounding> {
  const table = tableOf(heard);
  return table[Math.min(beat, table.length - 1)] ?? {};
}

/** What the layers with a pad play at a beat. */
function stackAt(heard: Heard, beat: Beat): Stack {
  const clips = heardAt(heard, beat);
  return Object.fromEntries(
    PAD_LAYERS.flatMap((layer) => (clips[layer] ? [[layer, clips[layer].sound]] : [])),
  );
}

/** In these the last bar of a phrase is another one than those before. */
const FILLS: readonly Phrase['ending'][] = ['lift', 'hats'];

export interface Bar {
  readonly beat: Beat;
  /** Since the first beat of the night. */
  readonly atS: number;
  readonly lengthS: number;
  readonly room: RoomId;
  /** What sounds on its first beat, but for what rests only in this bar, because it is the last one of a phrase. */
  readonly stack: Stack;
  readonly phrase: Phrase;
  readonly chapter: Chapter;
}

export interface Night {
  readonly seed: number;
  readonly heard: Heard;
  readonly bars: readonly Bar[];
  readonly phrases: readonly Phrase[];
  /** Those that began in time. The last one goes on. */
  readonly chapters: readonly Chapter[];
  readonly route: readonly StyleId[];
  /** When the listener wanted a layer to be silent. */
  readonly outs: readonly Out[];
}

/** An evening of so many minutes, bar by bar. */
export function nightFrom({ state, scores, outs }: FakeEvening, minutes: number): Night {
  const heard = heardIn(scores);
  const startFrame = heard.tempo[0]!.frame;
  const secondsTo = (beat: Beat) => (frameOf(heard.tempo, beat) - startFrame) / SAMPLE_RATE;
  const bars: Bar[] = [];
  const parts = state.chapters.flatMap((chapter) =>
    chapter.phrases.map((phrase) => ({ chapter, phrase })),
  );
  for (const { chapter, phrase } of parts)
    for (let beat = phrase.from; beat < phrase.from + phrase.beats; beat += BAR_BEATS) {
      const atS = secondsTo(beat);
      if (atS >= minutes * 60) break;
      const isFill = FILLS.includes(phrase.ending) && beat === endOf(phrase) - BAR_BEATS;
      const stack = stackAt(heard, isFill ? beat - BAR_BEATS : beat);
      const { room } = heard.tempo.findLast((each) => each.beat <= beat)!;
      const lengthS = secondsTo(beat + BAR_BEATS) - atS;
      bars.push({ beat, atS, lengthS, room, stack, phrase, chapter });
    }
  const end = bars.at(-1)!.beat;
  const chapters = state.chapters.filter(({ from }) => from <= end);
  return {
    seed: state.seed,
    ...{ heard, bars, chapters, outs },
    phrases: parts.map(({ phrase }) => phrase).filter(({ from }) => from <= end),
    route: chapters.map(({ style }) => style),
  };
}

const HALF_HOUR = 30;
const HOUR = 60;
/** The last chapter needs an end that is not the end of the measured time. */
const SPARE_S = 30;

function played(options: JamOptions, minutes: number): FakeEvening {
  const evening = new FakeEvening(options);
  evening.start();
  return evening.goOn(minutes * 60 + SPARE_S);
}

/** Half an hour each, without a tap, for listeners who hear the DJ for the first time. */
export const playStrangers = (pack: Pack, count: number): readonly Night[] =>
  Array.from({ length: count }, (_, i) =>
    nightFrom(played({ pack, seed: 1000 + 7919 * i, nights: [] }, HALF_HOUR), HALF_HOUR),
  );

/** So many nights of one listener. The DJ knows the last ten each time. */
export function playRegulars(pack: Pack, count: number): readonly Night[] {
  let known: readonly LastNight[] = [];
  return Array.from({ length: count }, (_, i) => {
    const evening = played({ pack, seed: 500_000 + 31 * i, nights: known }, HALF_HOUR);
    known = [nightOf(evening.state, HALF_HOUR * 60 * SAMPLE_RATE), ...known].slice(0, 10);
    return nightFrom(evening, HALF_HOUR);
  });
}

/** So many hours of each genre, with only that one locked in. */
export const playLocked = (pack: Pack, count: number): readonly Night[] =>
  pack.styles.flatMap((style, i) =>
    Array.from({ length: count }, (_, k) => {
      const seed = 900_000 + 101 * i + 7 * k;
      return nightFrom(played({ pack, seed, nights: [], locked: [style] }, HOUR), HOUR);
    }),
  );

/** Bass and band come and go as one, so on a quiet line they count as one change. */
const movesBetween = (a: Stack, b: Stack): number =>
  changesBetween(a, b) - (a.bass !== b.bass && a.band !== b.band ? 1 : 0);

/** Bars from each change of the stack to the next one, and at the end those that nothing changed any more. */
function distances(bars: readonly Bar[]): readonly number[] {
  const all: number[] = [];
  let last = 0;
  for (let i = 1; i < bars.length; i++)
    if (!isSameStack(bars[i]!.stack, bars[i - 1]!.stack)) {
      all.push(i - last);
      last = i;
    }
  return all;
}

/** How much of a list is its longest stretch that repeats one value, or two in turn. A timetable comes near 1. */
export function timetable(values: readonly number[]): number {
  let longest = 0;
  for (const period of [1, 2])
    for (let i = 0; i + period < values.length; i++) {
      let length = period;
      while (i + length < values.length && values[i + length] === values[i + length - period])
        length++;
      longest = Math.max(longest, length);
    }
  return longest / values.length;
}

/** Lengths in bars of the stretches in which this is so. The one at the end is left out if it is still going on. */
function runs(
  bars: readonly Bar[],
  isSo: (bar: Bar) => boolean,
  withLast = false,
): readonly number[] {
  const all: number[] = [];
  let length = 0;
  for (const bar of bars) {
    if (isSo(bar)) length++;
    else if (length) {
      all.push(length);
      length = 0;
    }
  }
  return withLast && length ? [...all, length] : all;
}

const sings = ({ stack }: Pick<Bar, 'stack'>) => stack.voice !== undefined;

// ===== Rules =====

type Loops = Partial<Record<PadLayer, Loop>>;

/** What must never sound together, whoever chose it. */
function clashes({ bass, band, riff, voice, ...drums }: Loops, room: RoomId): readonly string[] {
  const { snare, hats, perc } = drums;
  const bed = (band ?? bass)?.bed;
  const fits = (lead: Loop | undefined) => !lead || !bed || lead.over.includes(bed);
  const isOneSong = (a: Loop | undefined, b: Loop | undefined) => a && b && a.songId === b.songId;
  const isTwice = isOneSong(riff, band) && riff!.bar === band!.bar;
  const all = [bass, band, riff, voice, ...Object.values(drums)];
  const found: Readonly<Record<string, unknown>> = {
    'two beds': bass && band && bass.bed !== band.bed,
    'a riff that does not fit': !fits(riff),
    'a voice that does not fit': !fits(voice),
    'riff with voice': riff && voice,
    'a band twice': isTwice,
    'drums twice': isOneSong(perc, snare) || isOneSong(perc, hats),
    'two tempos': all.some((loop) => loop && loop.room !== room),
  };
  return Object.keys(found).filter((what) => found[what]);
}

const loopsIn = (pack: Pack, stack: Stack): Loops =>
  Object.fromEntries(layersIn(stack).map((layer) => [layer, pack.loops.get(stack[layer]!)!]));

/** So long the throw of the old tempo is heard in the new one, and it is in another key. */
const ECHO_BARS = 2;

/** Every bar in which a new key begins while the throw of the old tempo still echoes. */
export const newKeysOverEcho = ({ bars }: Pick<Night, 'bars'>): readonly string[] =>
  bars.flatMap(({ stack, beat, room }, i) => {
    const isEchoing = bars
      .slice(Math.max(0, i - ECHO_BARS), i)
      .some((bar) => bar.room !== room && bar.phrase.ending === 'throw');
    const isTuned = stack.bass ?? stack.band ?? stack.riff ?? stack.voice;
    return isEchoing && isTuned ? [`a new key over the old echo at beat ${beat}`] : [];
  });

/** Every beat on which something sounds that must not, with taps or without. */
export const brokenChords = (pack: Pack, { heard, bars }: Night): readonly string[] =>
  bars.flatMap(({ beat, room }) =>
    [0, 1, 2, 3].flatMap((i) => {
      const loops = loopsIn(pack, stackAt(heard, beat + i));
      return clashes(loops, room).map((what) => `${what} at beat ${beat + i}`);
    }),
  );

/** Every place where a rule of the music is broken, in words. The DJ alone never breaks one. */
export function brokenRules(pack: Pack, night: Night): readonly string[] {
  const { bars, heard, chapters, phrases } = night;
  const broken = [...newKeysOverEcho(night), ...brokenLines(pack, night), ...holes(pack, night)];
  for (const { layer, sound, from, anchor } of heard.clips) {
    if (layer === 'fx' || from > bars.at(-1)!.beat) continue;
    const phrase = phrases.findLast((each) => each.from <= from);
    if (phrase && (phrase.from - anchor) % beatsOf(layer) !== 0)
      broken.push(`${sound} is not in its place at beat ${from}`);
  }
  if (Math.max(...runs(bars, sings, true), 0) > 16) broken.push('a voice for more than 16 bars');
  const rests = runs(bars.slice(bars.findIndex(sings)), (bar) => !sings(bar));
  if (Math.min(...rests, 8) < 8) broken.push('a voice without a rest');
  const still = Math.max(...stillness(bars));
  if (still > 8) broken.push(`the same loops for ${still} bars`);
  const isBare = ({ stack, phrase }: Bar) =>
    sings({ stack }) && phrase.kind !== 'break' && drumsIn(stack) < 2;
  if (Math.max(...runs(bars, isBare, true), 0) > 4) broken.push('a voice over one drum part');
  for (const bar of bars) broken.push(...brokenKinds(heard, bar));
  for (const [i, { ending, from }] of phrases.entries())
    if (ending !== 'none' && phrases[i - 1]?.ending === ending)
      broken.push(`${ending} twice at beat ${from}`);
  for (const [i, { way, number, from }] of chapters.entries()) {
    // Between two cuts that would be near each other, another carry is the lesser evil.
    const isMeant = way === 'hinge' || (way === 'carry' && isCutResting(chapters, from));
    if (!isMeant && chapters[i - 1]?.way === way) broken.push(`${way} twice at ${number}`);
  }
  return [...broken, ...brokenChords(pack, night), ...silences(night)];
}

/** What changes where it must not, and more than two layers at once but where that is meant. */
function brokenLines(pack: Pack, { bars }: Night): readonly string[] {
  return bars.slice(1).flatMap(({ stack, phrase, beat }, i) => {
    const before = bars[i]!;
    const place = beat - phrase.from;
    const bedIn = (all: Loops) => (all.band ?? all.bass)?.bed;
    const [bed, bedBefore] = [bedIn(loopsIn(pack, stack)), bedIn(loopsIn(pack, before.stack))];
    const isNewBed = bed && bedBefore && bed !== bedBefore;
    const changes = changesBetween(before.stack, stack);
    // A drop, a turn up to the bed of the new variation, and a hinge.
    const isMeant =
      ['turn', 'hinge'].includes(phrase.kind) ||
      (place === 0 && (phrase.kind === 'peak' || ['turn', 'hinge'].includes(before.phrase.kind)));
    return [
      ...(isNewBed && place !== 0 ? [`a bed at beat ${beat}`] : []),
      ...(changes && place % (LOOP_BEATS / 2) !== 0 ? [`a change off the line at ${beat}`] : []),
      ...(changes > 2 && !isMeant ? [`${changes} changes at beat ${beat}`] : []),
    ];
  });
}

const CORE = ['kick', 'hats', 'bass', 'band'] as const;

/** What a phrase of this kind must have, or must not. */
function brokenKinds(heard: Heard, { stack, phrase, beat }: Bar): readonly string[] {
  const { kind, ending } = phrase;
  const broken: string[] = [];
  if (kind === 'groove' && CORE.some((layer) => !stack[layer])) broken.push('half a groove');
  if (kind === 'break' && (stack.kick || stack.bass)) broken.push('kick or bass in a break');
  if (FILLS.includes(ending) && beat === endOf(phrase) - BAR_BEATS) {
    const left = stackAt(heard, beat);
    const isLess = layersIn(left).every((layer) => left[layer] === stack[layer]);
    if (!isLess || layersIn(left).length < 2) broken.push('a hole before the line');
  }
  return broken.map((what) => `${what} at beat ${beat}`);
}

/** A single bar is a breath. From two on it is a hole. */
const HOLE_BARS = 2;

/**
 * Every place where for two bars or more too little sounds to carry. Meant are a hinge, the last bars before a stop, and
 * whatever the listener took out.
 */
export function holes(
  pack: Pack,
  { bars, phrases, outs }: Pick<Night, 'bars' | 'phrases' | 'outs'>,
): readonly string[] {
  const isMeant = ({ beat, phrase }: Bar) =>
    phrase.kind === 'hinge' ||
    (phrase.ending === 'stop' && endOf(phrase) - beat <= HOLE_BARS * BAR_BEATS) ||
    outs.some(({ from, to }) => from < beat + BAR_BEATS && beat < to);
  const isHole = (bar: Bar) =>
    !carries(bar.stack) && !isMeant(bar) && !isEchoing({ phrases }, bar.beat) && hasMore(pack, bar);
  return bars.flatMap((bar, i) => {
    if (!isHole(bar) || (i > 0 && isHole(bars[i - 1]!))) return [];
    const end = bars.findIndex((each, j) => j > i && !isHole(each));
    const length = (end < 0 ? bars.length : end) - i;
    const what = layersIn(bar.stack).join(' and ');
    return length < HOLE_BARS ? [] : [`only ${what} for ${length} bars at beat ${bar.beat}`];
  });
}

/** Whether the hand has something that could fill this up. In a break kick and bass are out, so there it can have nothing. */
function hasMore(pack: Pack, { stack, phrase, chapter: { hand } }: Bar): boolean {
  const bed = stack.band && pack.loops.get(stack.band)!.bed;
  if (phrase.kind !== 'break' || !bed) return true;
  const fitting = hand.riff.filter((id) => fitsOver(pack, id, bed));
  return fitting.length + hand.perc.length > 0;
}

/** For how many bars each stack goes on, with the last one. */
function stillness(bars: readonly Bar[]): readonly number[] {
  const all = distances(bars);
  return [...all, bars.length - all.reduce((sum, length) => sum + length, 0)];
}

/** Beats without any sound, but for the two before a drop. */
export function silences({ bars, heard }: Pick<Night, 'bars' | 'heard'>): readonly string[] {
  return bars.flatMap(({ beat, phrase }) =>
    [0, 1, 2, 3].flatMap((i) => {
      const isStop = phrase.ending === 'stop' && endOf(phrase) - beat - i <= 2;
      const isHeard = Object.keys(heardAt(heard, beat + i)).length > 0;
      return isHeard || isStop ? [] : [`silence at beat ${beat + i}`];
    }),
  );
}

/** Loops of a variation that do not fit the rest of it, in words. */
export function misfits(pack: Pack, { hand }: Variation): readonly string[] {
  const loopOf = (id: SoundId) => pack.loops.get(id)!;
  const { kick, snare, hats, perc, riff, voice, beds } = hand;
  const isOneCut = (a: Loop, b: Loop) => a.songId === b.songId && a.bar === b.bar;
  const beat = loopOf(kick[0]!);
  const strangers = [...riff, ...voice].filter(
    (id) => !beds.some((bed) => fitsOver(pack, id, bed)),
  );
  const isTwice = perc.some((id) => loopOf(id).songId === loopOf(hats[0]!).songId);
  return [
    ...strangers.map((id) => `${loopOf(id).layer} ${id}`),
    ...snare.filter((id) => !isOneCut(loopOf(id), beat)).map((id) => `snare ${id}`),
    ...(isTwice ? ['perc of the same song as the hats'] : []),
  ];
}

// ===== The table =====

export interface Row {
  /** Number of the acceptance test. */
  readonly test: number;
  readonly what: string;
  readonly value: number;
  readonly least?: number;
  readonly most?: number;
}
export const isRowMet = ({ value, least = -Infinity, most = Infinity }: Row): boolean =>
  value >= least && value <= most;

const loopsUntil = ({ bars }: Night, seconds: number) =>
  new Set(bars.flatMap(({ atS, stack }) => (atS < seconds ? Object.values(stack) : [])));
const shared = (a: ReadonlySet<SoundId>, b: ReadonlySet<SoundId>) =>
  [...a].filter((id) => b.has(id)).length / Math.min(a.size, b.size);

const TEN_MINUTES_S = 600;
const FORM_PHRASES = 40;

/** How alike any two nights are. */
function likeness(nights: readonly Night[]) {
  const loops = nights.map((night) => loopsUntil(night, TEN_MINUTES_S));
  const forms = nights.map(({ phrases }) =>
    phrases.filter(({ kind }) => kind !== 'hinge').slice(0, FORM_PHRASES),
  );
  const sameLoops: number[] = [];
  const sameMoment: number[] = [];
  const sameForm: number[] = [];
  let sameRoute = 0;
  for (let i = 0; i < nights.length; i++)
    for (let j = i + 1; j < nights.length; j++) {
      const [a, b] = [nights[i]!, nights[j]!];
      sameLoops.push(shared(loops[i]!, loops[j]!));
      if (a.route.join() === b.route.join()) sameRoute++;
      const [formA, formB] = [forms[i]!, forms[j]!];
      const alike = formA.filter(({ kind }, k) => formB[k]?.kind === kind);
      sameForm.push(alike.length / FORM_PHRASES);
      let [sounding, equal] = [0, 0];
      for (let k = 0; k < Math.min(300, a.bars.length, b.bars.length); k += 4)
        for (const layer of PAD_LAYERS) {
          const [x, y] = [a.bars[k]!.stack[layer], b.bars[k]!.stack[layer]];
          if (x || y) sounding++;
          if (x && x === y) equal++;
        }
      sameMoment.push(equal / sounding);
    }
  return { sameLoops, sameMoment, sameForm, sameRoute };
}

/** A change of tempo, and whether the genre that comes has none between the two. */
interface Move {
  readonly from: RoomId;
  readonly to: RoomId;
  readonly isNeighbour: boolean;
}
const movesIn = ({ rooms }: Pack, chapters: readonly Chapter[]): readonly Move[] =>
  chapters.slice(1).flatMap(({ style, room: to }, i) => {
    const { room: from } = chapters[i]!;
    const [first, last] = [from, to].map((id) => ROOM_IDS.indexOf(id)).toSorted((a, b) => a - b);
    const isBetween = (id: RoomId) => ROOM_IDS.indexOf(id) > first! && ROOM_IDS.indexOf(id) < last!;
    return from === to ? [] : [{ from, to, isNeighbour: !rooms.get(style)!.some(isBetween) }];
  });

/** For how many variations a tempo stays, each time but the last. */
function tempoStays(chapters: readonly Chapter[]): readonly number[] {
  const starts = chapters.flatMap(({ room }, i) => (room === chapters[i - 1]?.room ? [] : [i]));
  return starts.slice(1).map((start, i) => start - starts[i]!);
}

/** How much of the time each tempo has, but for those that never sound. */
function tempoShares(nights: readonly Night[]): ReadonlyMap<RoomId, number> {
  const seconds = new Map<RoomId, number>();
  for (const { bars } of nights)
    for (const { room, lengthS } of bars) seconds.set(room, (seconds.get(room) ?? 0) + lengthS);
  const all = [...seconds.values()].reduce((sum, its) => sum + its, 0);
  const heard = ROOM_IDS.filter((room) => seconds.has(room));
  return new Map(heard.map((room) => [room, seconds.get(room)! / all]));
}

type Limits = Pick<Row, 'least' | 'most'>;

/** How the tempo changes, whoever chose the genres. `perHour` says how often it may. */
function scoreTempos(
  pack: Pack,
  nights: readonly Night[],
  who: string,
  { hours, perHour, stay }: { hours: number; perHour: Limits; stay: Limits },
): readonly Row[] {
  const moves = nights.flatMap(({ chapters }) => movesIn(pack, chapters));
  const stays = nights.flatMap(({ chapters }) => tempoStays(chapters));
  const far = moves.map(({ from, to }) => 2 ** Math.abs(Math.log2(bpmOf(to) / bpmOf(from))) - 1);
  const near = moves.filter(({ isNeighbour }) => isNeighbour);
  return [
    row(18, `${who}: changes of tempo in an hour, mean`, moves.length / hours, perHour),
    row(18, `${who}: variations that a tempo stays, least`, Math.min(...stays), { least: 2 }),
    row(18, `${who}: variations that a tempo stays, mean`, mean(stays), stay),
    // The largest step from one tempo to the next is 20 %. Only from the slowest to the fastest it is more than 50 %.
    row(18, `${who}: how far the tempo moves, median`, quantile(far, 0.5), { most: 0.2 }),
    row(18, `${who}: how far the tempo moves, 95 %`, quantile(far, 0.95), { most: 0.5 }),
    row(18, `${who}: share of moves to a neighbour`, near.length / moves.length, { least: 0.6 }),
  ];
}

const row = (test: number, what: string, value: number, limits: Limits): Row => ({
  ...{ test, what, value: roundTo(value, 3) },
  ...limits,
});

/**
 * Nights that know nothing of each other, with every genre. A genre stays for several variations, so two nights that open
 * with the same one share some of its loops, and one genre can fill half of a half hour.
 */
export function scoreStrangers(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const each = <T>(of: (night: Night) => T) => nights.map(of);
  const all = <T>(of: (night: Night) => readonly T[]) => nights.flatMap(of);
  const largest = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity);
  const smallest = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b), Infinity);
  const secondsAt = ({ bars }: Night, beat: Beat) => bars.find((bar) => bar.beat >= beat)?.atS;
  const styles = each(({ route }) => new Set(route).size);
  const counts = each(({ chapters }) => chapters.length);
  // The first one is shorter on purpose, and the last one is not over.
  const stays = all((night) =>
    night.chapters.slice(2).map(({ from }, i) => {
      return secondsAt(night, from)! - secondsAt(night, night.chapters[i + 1]!.from)!;
    }),
  );
  const firstChange = each((night) => secondsAt(night, night.chapters[1]!.from)!);
  const largestStyle = each(({ bars }) => {
    const byStyle = new Map<StyleId, number>();
    for (const { chapter, lengthS } of bars)
      byStyle.set(chapter.style, (byStyle.get(chapter.style) ?? 0) + lengthS);
    const seconds = [...byStyle.values()];
    return largest(seconds) / seconds.reduce((a, b) => a + b, 0);
  });
  const hinges = each(({ phrases }) => phrases.filter(({ kind }) => kind === 'hinge').length);
  const { sameLoops, sameMoment, sameForm, sameRoute } = likeness(nights);
  const gaps = each(({ bars }) => distances(bars));
  const peaks = all(({ bars }) => {
    const starts = bars.flatMap(({ phrase, beat }, i) =>
      phrase.kind === 'peak' && phrase.from === beat ? [i] : [],
    );
    return starts.slice(1).map((bar, i) => bar - starts[i]!);
  });
  const bars = all((night) => night.bars);
  const quiet = all((night) => quietLines(night.bars));
  const songsAt = ({ stack }: Bar) =>
    new Set(Object.values(stack).map((id) => pack.loops.get(id)!.songId)).size;
  const genres = each(({ route }) => genresOf(route));
  const changes = genres.map(({ length }) => length - 1);
  const goings = genres.flatMap((route) => route.slice(1).map((to, i) => [route[i]!, to] as const));
  const near = goings.filter(([from, to]) => STYLE[from].near.includes(to));
  const songs = all(({ chapters }) => chapters.map(({ hand }) => songsIn(pack, hand).length));
  const strange = all(({ chapters }) => chapters.flatMap((chapter) => misfits(pack, chapter)));
  const shareOf = (isSo: (bar: Bar) => boolean) => bars.filter(isSo).length / bars.length;
  return [
    row(1, 'genres in half an hour, least', smallest(styles), { least: 3 }),
    row(1, 'genres in half an hour, median', quantile(styles, 0.5), { least: 4 }),
    row(1, 'changes of genre in half an hour, least', smallest(changes), { least: 3 }),
    row(1, 'changes of genre in half an hour, most', largest(changes), { most: 6 }),
    row(1, 'share of these to a near genre', near.length / goings.length, { least: 0.9 }),
    row(2, 'variations in half an hour, least', smallest(counts), { least: 15 }),
    row(2, 'variations in half an hour, most', largest(counts), { most: 22 }),
    row(2, 'seconds of a variation, least', smallest(stays), { least: 78 }),
    row(2, 'seconds of a variation, median', quantile(stays, 0.5), { least: 80, most: 120 }),
    row(2, 'seconds of a variation, most', largest(stays), { most: 130 }),
    row(3, 'seconds to the first change, least', smallest(firstChange), { least: 50 }),
    row(3, 'seconds to the first change, most', largest(firstChange), { most: 90 }),
    row(4, 'share of the largest genre, most', largest(largestStyle), { most: 0.6 }),
    row(4, 'changes of tempo, median', quantile(hinges, 0.5), { least: 1 }),
    row(4, 'changes of tempo, most', largest(hinges), { most: 6 }),
    row(5, 'same loops in 10 min, median', quantile(sameLoops, 0.5), { most: 0.2 }),
    row(5, 'same loops in 10 min, 95 %', quantile(sameLoops, 0.95), { most: 0.4 }),
    row(7, 'same loop at the same moment, median', quantile(sameMoment, 0.5), { most: 0.02 }),
    // Two listeners who get the same first two songs by chance hear the same loops of them, as a song on the card is heard.
    row(7, 'same loop at the same moment, most', largest(sameMoment), { most: 0.35 }),
    row(8, 'same form, median', quantile(sameForm, 0.5), { most: 0.3 }),
    row(8, 'same form, 95 %', quantile(sameForm, 0.95), { most: 0.45 }),
    row(9, 'share of pairs with the same order of styles', sameRoute / sameForm.length, {
      most: 0.001,
    }),
    row(10, 'bars with the same loops, most', largest(all((night) => stillness(night.bars))), {
      most: 8,
    }),
    row(10, 'bars between changes, median', quantile(gaps.flat(), 0.5), { least: 4, most: 8 }),
    row(11, 'share that is a timetable, most', largest(gaps.map(timetable)), { most: 0.12 }),
    row(12, 'bars between peaks, median', quantile(peaks, 0.5), {}),
    row(12, 'bars between peaks, most', largest(peaks), { most: 136 }),
    row(12, 'share of bars with a voice', shareOf(sings), { least: 0.3, most: 0.5 }),
    row(12, 'bars of a voice, most', largest(all((night) => runs(night.bars, sings, true))), {
      most: 16,
    }),
    row(12, 'bars without a voice, most', largest(all((night) => withoutVoice(night.bars))), {
      most: 88,
    }),
    row(13, 'layers that change on a quiet line, mean', mean(quiet.map(({ changed }) => changed)), {
      most: 1.5,
    }),
    row(
      13,
      'layers that change on a quiet line, 95 %',
      quantile(
        quiet.map(({ changed }) => changed),
        0.95,
      ),
      { most: 3 },
    ),
    row(13, 'share of layers that go on, mean', mean(quiet.map(({ kept }) => kept)), {
      least: 0.7,
    }),
    row(
      14,
      'share of bars with 3 layers or more',
      shareOf((bar) => layersIn(bar.stack).length >= 3),
      {
        least: 0.75,
      },
    ),
    row(
      14,
      'share of bars with 2 songs or more',
      shareOf((bar) => songsAt(bar) > 1),
      { least: 0.2 },
    ),
    row(16, 'songs in a variation, least', smallest(songs), { least: 2 }),
    row(16, 'songs in a variation, most', largest(songs), { most: 4 }),
    row(16, 'loops of a variation that do not fit it', strange.length, { most: 0 }),
    row(15, 'broken rules', all((night) => brokenRules(pack, night)).length, { most: 0 }),
    // Two genres that follow each other mostly share a tempo. More than one change in five minutes would be restless.
    ...scoreTempos(pack, nights, 'all genres', {
      ...{ hours: nights.length / 2, perHour: { least: 4, most: 12 }, stay: {} },
    }),
    // These depend on what the pack has.
    ...[...tempoShares(nights)].map(([room, share]) =>
      row(18, `all genres: share of ${Math.round(bpmOf(room))} BPM`, share, {}),
    ),
  ];
}

const withoutVoice = (bars: readonly Bar[]) => runs(bars, (bar) => !sings(bar), true);

/** Lines inside a variation that are no peak, no break and no way out of one. */
function quietLines(bars: readonly Bar[]) {
  return bars.slice(BAR_BEATS).flatMap((bar, i) => {
    const before = bars[i + BAR_BEATS - 1]!;
    const isLine = (bar.beat - bar.phrase.from) % (LOOP_BEATS / 2) === 0;
    const isNewPhrase = bar.phrase !== before.phrase;
    const isLoud =
      (isNewPhrase && ['peak', 'break', 'turn', 'hinge'].includes(bar.phrase.kind)) ||
      ['break', 'open'].includes(before.phrase.kind);
    if (!isLine || isLoud) return [];
    const sounding = layersIn(before.stack);
    const kept = sounding.filter((layer) => before.stack[layer] === bar.stack[layer]);
    return [
      { changed: movesBetween(before.stack, bar.stack), kept: kept.length / sounding.length },
    ];
  });
}

/** One listener, night after night, each night knowing the ones before. */
export function scoreRegulars(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const loops = nights.map((night) => loopsUntil(night, TEN_MINUTES_S));
  const again = loops.slice(1).map((mine, i) => shared(mine, loops[i]!));
  const opens = nights.slice(1).filter(({ route }, i) => route[0] === nights[i]!.route[0]);
  const beginning = ({ route }: Night) => genresOf(route).slice(0, 3).join();
  const known = nights.filter((night, i) =>
    nights.slice(Math.max(0, i - 10), i).some((other) => beginning(other) === beginning(night)),
  );
  const broken = nights.flatMap((night) => brokenRules(pack, night));
  return [
    row(6, 'loops of last night in 10 min, median', quantile(again, 0.5), { most: 0.08 }),
    row(6, 'loops of last night in 10 min, 95 %', quantile(again, 0.95), { most: 0.2 }),
    row(9, 'nights that begin as one of the last ten', known.length, { most: 0 }),
    row(9, 'share of nights that open as the last one', opens.length / (nights.length - 1), {
      most: 0.02,
    }),
    row(15, 'broken rules, one listener', broken.length, { most: 0 }),
  ];
}

/** Hours of a single genre, in all the tempos that it has. */
export function scoreLocked(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const cuts = nights.map((night) => cutsIn(night).length);
  const between = nights.flatMap((night) => {
    const beats = cutsIn(night);
    return beats.slice(1).map((beat, i) => (beat - beats[i]!) / BAR_BEATS);
  });
  const strangers = nights.filter(({ route }) => new Set(route).size > 1);
  const early: string[] = [];
  const shares = nights.map(({ chapters, route }) => {
    const bands = [...pack.loops.values()].filter(
      ({ layer, style }) => layer === 'band' && style === route[0],
    );
    const songsIn = (some: readonly Loop[]) => new Set(some.map(({ songId }) => songId));
    const bases = chapters.map(({ hand }) => baseOf(pack, hand));
    const turnsOf = (song: string, end: number) =>
      bases.slice(0, end).filter((base) => base === song).length;
    for (const [i, base] of bases.entries()) {
      const there = songsIn(bands.filter((band) => isOneHome(band, chapters[i]!)));
      if ([...there].some((song) => turnsOf(song, i) < turnsOf(base, i))) early.push(base);
    }
    // A genre with many tempos can have more songs than an hour has room for.
    return new Set(bases).size / Math.min(songsIn(bands).size, bases.length);
  });
  const broken = nights.flatMap((night) => brokenRules(pack, night));
  return [
    row(17, 'hours of one genre with another one in it', strangers.length, { most: 0 }),
    row(17, 'songs that are the base again before the others', early.length, { most: 0 }),
    row(17, 'share of its songs that are the base, least', Math.min(...shares), { least: 0.8 }),
    row(17, 'broken rules, one genre', broken.length, { most: 0 }),
    row(17, 'cuts in an hour, most', Math.max(...cuts), { most: 3 }),
    row(17, 'bars between two cuts, least', Math.min(...between), { least: 400 }),
    ...scoreWide(pack, nights),
  ];
}

/** Of these hours those of a genre that has several tempos. */
function scoreWide(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const wide = nights.filter(({ route }) => pack.rooms.get(route[0]!)!.length > 1);
  if (!wide.length) return [];
  const reached = wide.map(({ route, chapters }) => {
    return new Set(chapters.map(({ room }) => room)).size / pack.rooms.get(route[0]!)!.length;
  });
  const leastHeard = pack.styles.flatMap((style) => {
    const its = wide.filter(({ route }) => route[0] === style);
    return its.length ? [Math.min(...tempoShares(its).values())] : [];
  });
  const turns = wide.map(({ chapters }) => {
    const bases = chapters.map(({ hand }) => baseOf(pack, hand));
    return Math.max(...bases.map((song) => bases.filter((base) => base === song).length));
  });
  const who = 'one genre with several tempos';
  return [
    row(18, `${who}: share of them in an hour, mean`, mean(reached), { least: 0.9 }),
    // Three minutes of an hour.
    row(18, `${who}: share of the one heard least`, Math.min(...leastHeard), { least: 0.05 }),
    // Every quarter of an hour.
    row(18, `${who}: times that a song is the base, most`, Math.max(...turns), { most: 4 }),
    ...scoreTempos(pack, wide, who, {
      ...{ hours: wide.length, perHour: { least: 6, most: 14 }, stay: { least: 2.5, most: 4 } },
    }),
  ];
}

/** Where a variation begins with a hard cut. */
const cutsIn = ({ chapters }: Pick<Night, 'chapters'>): readonly Beat[] =>
  chapters.filter(({ way }) => way === 'cut').map(({ from }) => from);
