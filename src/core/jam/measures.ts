// The numbers by which the DJ of the loops is judged, over many simulated nights: whether they differ, whether they are
// monotonous, and whether they are smooth. For the tests and for `score-jam`. The app never imports this. None of it says
// that something sounds good.
import { mean, quantile, roundTo } from '../lib/stats.ts';
import { carries } from './arrange.ts';
import { FakeEvening } from './fake-evening.ts';
import { nightOf, type Chapter, type Phrase, type Stack } from './jam.ts';
import {
  BAR_BEATS,
  LOOP_BEATS,
  PAD_LAYERS,
  SAMPLE_RATE,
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

export interface Bar {
  readonly beat: Beat;
  /** Since the first beat of the night. */
  readonly atS: number;
  readonly lengthS: number;
  readonly room: RoomId;
  /** What sounds on its first beat. */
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
}

/** An evening of so many minutes, bar by bar. */
export function nightFrom({ state, scores }: FakeEvening, minutes: number): Night {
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
      const sounding = heardAt(heard, beat);
      const stack = Object.fromEntries(
        PAD_LAYERS.flatMap((layer) => (sounding[layer] ? [[layer, sounding[layer].sound]] : [])),
      ) as Stack;
      const { room } = heard.tempo.findLast((each) => each.beat <= beat)!;
      const lengthS = secondsTo(beat + BAR_BEATS) - atS;
      bars.push({ beat, atS, lengthS, room, stack, phrase, chapter });
    }
  const end = bars.at(-1)!.beat;
  const chapters = state.chapters.filter(({ from }) => from <= end);
  return {
    seed: state.seed,
    ...{ heard, bars, chapters },
    phrases: parts.map(({ phrase }) => phrase).filter(({ from }) => from <= end),
    route: chapters.map(({ style }) => style),
  };
}

const MINUTES = 30;
/** The last chapter needs an end that is not the end of the measured time. */
const SPARE_S = 30;

function played(pack: Pack, seed: number, nights: readonly LastNight[]): FakeEvening {
  const evening = new FakeEvening({ pack, seed, nights });
  evening.start();
  return evening.goOn(MINUTES * 60 + SPARE_S);
}

/** Half an hour each, without a tap, for listeners who hear the DJ for the first time. */
export const playStrangers = (pack: Pack, count: number): readonly Night[] =>
  Array.from({ length: count }, (_, i) => nightFrom(played(pack, 1000 + 7919 * i, []), MINUTES));

/** So many nights of one listener. The DJ knows the last ten each time. */
export function playRegulars(pack: Pack, count: number): readonly Night[] {
  let known: readonly LastNight[] = [];
  return Array.from({ length: count }, (_, i) => {
    const evening = played(pack, 500_000 + 31 * i, known);
    known = [nightOf(evening.state, MINUTES * 60 * SAMPLE_RATE), ...known].slice(0, 10);
    return nightFrom(evening, MINUTES);
  });
}

const isSame = (a: Stack, b: Stack) => PAD_LAYERS.every((layer) => a[layer] === b[layer]);
/** Bass and band come and go as one, so they count as one change. */
const changesBetween = (a: Stack, b: Stack): number => {
  const changed = PAD_LAYERS.filter((layer) => a[layer] !== b[layer]);
  return changed.length - (changed.includes('bass') && changed.includes('band') ? 1 : 0);
};
const layersOf = (stack: Stack): readonly PadLayer[] => PAD_LAYERS.filter((layer) => stack[layer]);

/** Bars from each change of the stack to the next one, and at the end those that nothing changed any more. */
function distances(bars: readonly Bar[]): readonly number[] {
  const all: number[] = [];
  let last = 0;
  for (let i = 1; i < bars.length; i++)
    if (!isSame(bars[i]!.stack, bars[i - 1]!.stack)) {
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

const sings = ({ stack }: Bar) => stack.voice !== undefined;

// ===== Rules =====

type Loops = Partial<Record<PadLayer, Loop>>;

/** What must never sound together, whoever chose it. */
function clashes({ bass, band, riff, voice, ...all }: Loops, room: RoomId): readonly string[] {
  const bed = (band ?? bass)?.bed;
  const { drums, shakers } = all;
  const fits = (lead: Loop | undefined) => !lead || !bed || lead.over.includes(bed);
  const isTwice = riff && band && riff.songId === band.songId && riff.bar === band.bar;
  const found: Readonly<Record<string, unknown>> = {
    'two beds': bass && band && bass.bed !== band.bed,
    'a riff that does not fit': !fits(riff),
    'a voice that does not fit': !fits(voice),
    'riff with voice': riff && voice,
    'a band twice': isTwice,
    'drums twice': drums && shakers && drums.songId === shakers.songId,
    'two tempos': [bass, band, riff, voice, drums, shakers].some((x) => x && x.room !== room),
  };
  return Object.keys(found).filter((what) => found[what]);
}

const loopsIn = (pack: Pack, stack: Stack): Loops =>
  Object.fromEntries(layersOf(stack).map((layer) => [layer, pack.loops.get(stack[layer]!)!]));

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
export function brokenChords(pack: Pack, { heard, bars }: Night): readonly string[] {
  return bars.flatMap(({ beat, room }) =>
    [0, 1, 2, 3].flatMap((i) => {
      const clips = heardAt(heard, beat + i);
      const stack = Object.fromEntries(
        PAD_LAYERS.flatMap((layer) => (clips[layer] ? [[layer, clips[layer].sound]] : [])),
      ) as Stack;
      return clashes(loopsIn(pack, stack), room).map((what) => `${what} at beat ${beat + i}`);
    }),
  );
}

/** Every place where a rule of the music is broken, in words. The DJ alone never breaks one. */
export function brokenRules(pack: Pack, night: Night): readonly string[] {
  const { bars, heard, chapters, phrases } = night;
  const broken: string[] = [...newKeysOverEcho(night)];
  for (const [i, { stack, phrase, beat }] of bars.entries()) {
    const before = bars[i - 1];
    if (!before) continue;
    const place = beat - phrase.from;
    const bedIn = (all: Loops) => (all.band ?? all.bass)?.bed;
    const [bed, bedBefore] = [bedIn(loopsIn(pack, stack)), bedIn(loopsIn(pack, before.stack))];
    if (bed && bedBefore && bed !== bedBefore && place !== 0) broken.push(`a bed at beat ${beat}`);
    const isNew = (layer: PadLayer) => stack[layer] && stack[layer] !== before.stack[layer];
    if ((isNew('drums') || isNew('shakers')) && place % (LOOP_BEATS / 2) !== 0)
      broken.push(`drums off the line at beat ${beat}`);
  }
  for (const { layer, sound, from, anchor } of heard.clips) {
    if (layer === 'fx' || from > bars.at(-1)!.beat) continue;
    const phrase = phrases.findLast((each) => each.from <= from);
    if (phrase && (phrase.from - anchor) % LOOP_BEATS !== 0)
      broken.push(`${sound} is not in its place at beat ${from}`);
  }
  if (Math.max(...runs(bars, sings, true), 0) > 16) broken.push('a voice for more than 16 bars');
  const rests = runs(bars.slice(bars.findIndex(sings)), (bar) => !sings(bar));
  if (Math.min(...rests, 8) < 8) broken.push('a voice without a rest');
  const still = Math.max(...stillness(bars));
  if (still > 16) broken.push(`the same loops for ${still} bars`);
  // The first bars have no drums on purpose, and two tempos have a rule of their own.
  const isOwn = ({ kind }: Phrase) => kind === 'open' || kind === 'hinge';
  for (const { stack, phrase, beat } of bars)
    if (!isOwn(phrase) && !carries(stack)) broken.push(`too little at beat ${beat}`);
  for (const [i, { ending, from }] of phrases.entries())
    if (ending !== 'none' && phrases[i - 1]?.ending === ending)
      broken.push(`${ending} twice at beat ${from}`);
  for (const [i, { way, number }] of chapters.entries())
    if (way !== 'hinge' && chapters[i - 1]?.way === way) broken.push(`${way} twice at ${number}`);
  return [...broken, ...brokenChords(pack, night), ...silences(night)];
}

/** For how many bars each stack goes on, with the last one. */
function stillness(bars: readonly Bar[]): readonly number[] {
  const all = distances(bars);
  return [...all, bars.length - all.reduce((sum, length) => sum + length, 0)];
}

/** Beats without any sound, but for the two before a drop. */
function silences({ bars, heard }: Pick<Night, 'bars' | 'heard'>): readonly string[] {
  return bars.flatMap(({ beat, phrase }) =>
    [0, 1, 2, 3].flatMap((i) => {
      const toEnd = phrase.from + phrase.beats - beat - i;
      const isStop = phrase.ending === 'stop' && toEnd <= 2;
      const isHeard = Object.keys(heardAt(heard, beat + i)).length > 0;
      return isHeard || isStop ? [] : [`silence at beat ${beat + i}`];
    }),
  );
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

/** Tests 1 to 5 and 7 to 14: nights that know nothing of each other. */
export function scoreStrangers(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const row = (test: number, what: string, value: number, limits: Pick<Row, 'least' | 'most'>) => ({
    ...{ test, what, value: roundTo(value, 3) },
    ...limits,
  });
  const each = <T>(of: (night: Night) => T) => nights.map(of);
  const all = <T>(of: (night: Night) => readonly T[]) => nights.flatMap(of);
  const largest = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity);
  const smallest = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b), Infinity);
  const secondsAt = ({ bars }: Night, beat: Beat) => bars.find((bar) => bar.beat >= beat)?.atS;
  const styles = each(({ route }) => new Set(route).size);
  const counts = each(({ chapters }) => chapters.length);
  const stays = all((night) =>
    night.chapters.slice(1).map(({ from }, i) => {
      return secondsAt(night, from)! - secondsAt(night, night.chapters[i]!.from)!;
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
  const stylesAt = ({ stack }: Bar) =>
    new Set(Object.values(stack).map((id) => pack.loops.get(id)!.style)).size;
  const shareOf = (isSo: (bar: Bar) => boolean) => bars.filter(isSo).length / bars.length;
  return [
    row(1, 'styles in a session, least', smallest(styles), { least: 5 }),
    row(1, 'styles in a session, median', quantile(styles, 0.5), { least: 6 }),
    row(2, 'chapters in a session, least', smallest(counts), { least: 10 }),
    row(2, 'chapters in a session, most', largest(counts), { most: 20 }),
    row(2, 'seconds of a chapter, least', smallest(stays), { least: 45 }),
    row(2, 'seconds of a chapter, median', quantile(stays, 0.5), {}),
    row(2, 'seconds of a chapter, most', largest(stays), { most: 200 }),
    row(3, 'seconds to the first change, median', quantile(firstChange, 0.5), {}),
    row(3, 'seconds to the first change, most', largest(firstChange), { most: 150 }),
    row(4, 'share of the largest style, most', largest(largestStyle), { most: 0.45 }),
    row(4, 'changes of tempo, least', smallest(hinges), { least: 2 }),
    row(4, 'changes of tempo, most', largest(hinges), { most: 8 }),
    row(5, 'same loops in 10 min, median', quantile(sameLoops, 0.5), { most: 0.2 }),
    row(5, 'same loops in 10 min, 95 %', quantile(sameLoops, 0.95), { most: 0.32 }),
    row(7, 'same loop at the same moment, median', quantile(sameMoment, 0.5), { most: 0.02 }),
    row(7, 'same loop at the same moment, most', largest(sameMoment), { most: 0.2 }),
    row(8, 'same form, median', quantile(sameForm, 0.5), { most: 0.3 }),
    row(8, 'same form, 95 %', quantile(sameForm, 0.95), { most: 0.45 }),
    row(9, 'pairs with the same order of styles', sameRoute, { most: 0 }),
    row(10, 'bars with the same loops, most', largest(all((night) => stillness(night.bars))), {
      most: 16,
    }),
    row(10, 'bars between changes, median', quantile(gaps.flat(), 0.5), { least: 4, most: 8 }),
    row(11, 'share that is a timetable, most', largest(gaps.map(timetable)), { most: 0.12 }),
    row(12, 'bars between peaks, median', quantile(peaks, 0.5), {}),
    row(12, 'bars between peaks, most', largest(peaks), { most: 128 }),
    row(12, 'share of bars with a voice', shareOf(sings), { least: 0.3, most: 0.5 }),
    row(12, 'bars of a voice, most', largest(all((night) => runs(night.bars, sings, true))), {
      most: 16,
    }),
    row(12, 'bars without a voice, most', largest(all((night) => withoutVoice(night.bars))), {
      most: 72,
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
      shareOf((b) => layersOf(b.stack).length >= 3),
      {
        least: 0.75,
      },
    ),
    row(
      14,
      'share of bars with 2 styles or more',
      shareOf((bar) => stylesAt(bar) > 1),
      {
        least: 0.1,
      },
    ),
    row(15, 'broken rules', all((night) => brokenRules(pack, night)).length, { most: 0 }),
  ];
}

const withoutVoice = (bars: readonly Bar[]) => runs(bars, (bar) => !sings(bar), true);

/** Lines inside a style that are no peak, no break and no way out of one. */
function quietLines(bars: readonly Bar[]) {
  return bars.slice(BAR_BEATS).flatMap((bar, i) => {
    const before = bars[i + BAR_BEATS - 1]!;
    const isLine = (bar.beat - bar.phrase.from) % (LOOP_BEATS / 2) === 0;
    const isNewPhrase = bar.phrase !== before.phrase;
    const isLoud =
      (isNewPhrase && ['peak', 'break', 'turn', 'hinge'].includes(bar.phrase.kind)) ||
      ['break', 'open'].includes(before.phrase.kind);
    if (!isLine || isLoud) return [];
    const sounding = layersOf(before.stack);
    const kept = sounding.filter((layer) => before.stack[layer] === bar.stack[layer]);
    return [
      { changed: changesBetween(before.stack, bar.stack), kept: kept.length / sounding.length },
    ];
  });
}

/** Tests 6 and 9: one listener, night after night, each night knowing the ones before. */
export function scoreRegulars(pack: Pack, nights: readonly Night[]): readonly Row[] {
  const loops = nights.map((night) => loopsUntil(night, TEN_MINUTES_S));
  const again = loops.slice(1).map((mine, i) => shared(mine, loops[i]!));
  const opens = nights.slice(1).filter(({ route }, i) => route[0] === nights[i]!.route[0]);
  const beginning = ({ route }: Night) => route.slice(0, 3).join();
  const known = nights.filter((night, i) =>
    nights.slice(Math.max(0, i - 10), i).some((other) => beginning(other) === beginning(night)),
  );
  const broken = nights.flatMap((night) => brokenRules(pack, night));
  return [
    {
      test: 6,
      what: 'loops of last night in 10 min, median',
      value: quantile(again, 0.5),
      most: 0.08,
    },
    {
      test: 6,
      what: 'loops of last night in 10 min, 95 %',
      value: quantile(again, 0.95),
      most: 0.16,
    },
    { test: 9, what: 'nights that begin as one of the last ten', value: known.length, most: 0 },
    {
      ...{ test: 9, what: 'share of nights that open as the last one' },
      ...{ value: opens.length / (nights.length - 1), most: 0.02 },
    },
    { test: 15, what: 'broken rules, one listener', value: broken.length, most: 0 },
  ].map((row) => ({ ...row, value: roundTo(row.value, 3) }));
}
