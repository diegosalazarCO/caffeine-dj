// Taps at any moment: in a break, between two tempos, in the middle of a change and right after other taps. Each one is
// judged by the scores alone, so by what a listener would hear.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import { isKept } from './arrange.ts';
import { chapterAt, lineAt, phraseAt, phrasesOf, soundingAt } from './course.ts';
import { anyTap, FakeEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import { bedOf, fitsOver, openingOf } from './hand.ts';
import { wantsOf, type JamState, type Tap } from './jam.ts';
import type { Random } from './journey.ts';
import { PAD_LAYERS, SAMPLE_RATE, STYLE, STYLES, type PadLayer } from './loops.ts';
import { heardAt, heardIn, newKeysOverEcho, nightFrom, type Heard } from './measures.ts';
import { beatOf, frameOf, type Beat } from './score.ts';
import { isComing, isIn } from './taps.ts';

const pack = fakePack();
const NOTICE_FRAMES = 0.12 * SAMPLE_RATE;

interface Moment {
  /** A copy, so that every tap starts from what came before without the ones that were tried out. */
  readonly evening: FakeEvening;
  readonly now: Beat;
  /** The first beat that can still be changed, and the first bar line. */
  readonly beat: Beat;
  readonly bar: Beat;
}

function momentOf(evening: FakeEvening): Moment {
  const { tempo } = evening.state;
  const beat = Math.ceil(beatOf(tempo, evening.nowFrame + NOTICE_FRAMES));
  const now = beatOf(tempo, evening.nowFrame);
  return { evening: evening.fork(), now, beat, bar: 4 * Math.ceil(beat / 4) };
}

function moments(count: number, seed: number, random: Random): readonly Moment[] {
  let evening = new FakeEvening({ pack, seed, nights: [] });
  return Array.from({ length: count }, (_, i) => {
    if (i % 40 === 0) {
      evening = new FakeEvening({ pack, seed: seed + i, nights: [] });
      evening.start();
      evening.goOn(1);
    }
    evening.goOn(30 * random());
    while (random() < 0.5) {
      evening.happens({ type: 'tap', tap: anyTap(evening.state, random) });
      evening.goOn(random(), 0.5);
    }
    return momentOf(evening);
  });
}

/** What is heard if this is tapped, and then nothing more for so long. */
function heardAfter({ evening }: Moment, tap: Tap, seconds: number): Heard {
  evening.happens({ type: 'tap', tap });
  evening.goOn(seconds);
  return heardIn(evening.scores);
}

/** The first beat from here on at which this is so. */
function firstBeat(from: Beat, isSo: (beat: Beat) => boolean): Beat {
  for (let beat = from; beat < from + 400; beat++) if (isSo(beat)) return beat;
  return Infinity;
}

/** Lets time go by until a tap counts from this beat on. */
const goUpTo = (evening: FakeEvening, beat: Beat) =>
  evening.goOn(
    (frameOf(evening.state.tempo, beat - 0.5) - NOTICE_FRAMES) / SAMPLE_RATE - evening.nowS,
  );

const soundsAt = (heard: Heard, beat: Beat): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(heardAt(heard, beat)).map(([layer, { sound }]) => [layer, sound]),
  );
const roomOf = ({ tempo }: JamState, beat: Beat) =>
  tempo.findLast((each) => each.beat <= beat)!.room;
/** The new tempo has begun, and the echo of the old key still rings. */
const isEchoing = ({ tempo }: JamState, bar: Beat) =>
  tempo.some(({ beat }) => beat > 0 && beat <= bar && bar < beat + 8);
const isHinge = (state: JamState, beat: Beat) => phraseAt(state, beat).kind === 'hinge';
const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), 0);

describe('1,000 taps on layers at any moment', () => {
  const random = seededRandom(1);
  const tries = moments(1000, 100, random).map((moment) => {
    const { beat, bar } = moment;
    const layer = PAD_LAYERS[Math.floor(6 * random())]!;
    const before = moment.evening.state;
    const wasIn = isIn(before, layer, beat);
    const heard = heardAfter(moment, { type: 'layer', layer }, 75);
    const after = moment.evening.state;
    const isHeard = (at: Beat) => heardAt(heard, at)[layer] !== undefined;
    // A layer that rests before a drop comes back with it, so the rest of a tapped layer is counted from its first beat.
    const from = firstBeat(beat, isHeard);
    const tempo = before.tempo.findLast((each) => each.beat <= bar && each.beat > 0);
    const isBetween = isHinge(before, bar) || (tempo !== undefined && bar < tempo.beat + 8);
    return { layer, wasIn, beat, bar, before, after, heard, isHeard, from, isBetween };
  });
  const outs = tries.filter(({ wasIn }) => wasIn);
  const ins = tries.filter(({ wasIn }) => !wasIn);

  it('are taps of both kinds', () => {
    expect(outs.length).toBeGreaterThan(300);
    expect(ins.length).toBeGreaterThan(300);
  });

  it('silence a layer on the next beat, for 32 bars', () => {
    const early = outs.filter(({ beat, from }) => from < beat + 128);
    // The drums come back after 4 bars where nothing else is left, or when a voice that was left alone has to rest.
    for (const { layer, beat, from, heard } of early) {
      expect(layer).toBe('drums');
      if (Object.keys(soundsAt(heard, beat)).join() === 'voice') {
        expect(Object.keys(soundsAt(heard, from - 1))).toEqual(['voice']);
        expect(soundsAt(heard, from).voice).toBeUndefined();
        continue;
      }
      expect(from).toBeGreaterThan(beat + 12);
      expect(from).toBeLessThanOrEqual(beat + 16);
      expect(soundsAt(heard, beat)).toEqual({});
    }
    expect(early.length).toBeLessThan(0.05 * outs.length);
  });

  it('leave silence only where nothing else sounded, and for 4 bars at most', () => {
    const isRest = (after: JamState, at: Beat) => {
      const phrase = phraseAt(after, at);
      return phrase.ending === 'stop' && at >= phrase.from + phrase.beats - 2;
    };
    for (const { beat, before, layer, after, heard } of outs) {
      const { [layer]: _, ...others } = lineAt(before, beat).stack;
      const wasLast = Object.keys(others).length === 0;
      for (let at = beat; at < beat + 128; at++) {
        if (Object.keys(soundsAt(heard, at)).length > 0 || isRest(after, at)) continue;
        expect(wasLast).toBe(true);
        expect(at).toBeLessThan(beat + 16);
      }
    }
  });

  it('bring in drums, shakers, bass and band every time, and a riff or a voice where one fits', () => {
    const missing = ins.filter(({ from, bar }) => from > bar + 24);
    expect(missing.filter(({ layer }) => layer !== 'riff' && layer !== 'voice')).toEqual([]);
    expect(missing.length).toBeLessThan(0.05 * ins.length);
  });

  it('bring in a layer at the next bar line, and a voice or a riff within 3 bars more', () => {
    const quick = ins.filter(({ isBetween, from, bar }) => !isBetween && from <= bar + 24);
    const waitsOf = (...layers: readonly string[]) =>
      quick.filter(({ layer }) => layers.includes(layer)).map(({ from, bar }) => from - bar);
    expect(most(waitsOf('drums', 'shakers', 'bass', 'band'))).toBe(0);
    expect(most(waitsOf('voice'))).toBeLessThanOrEqual(12);
    // Only while an old bed still plays on for a moment and no riff fits both.
    const riffs = waitsOf('riff');
    expect(most(riffs)).toBeLessThanOrEqual(12);
    expect(riffs.filter((wait) => wait > 0).length).toBeLessThan(0.1 * riffs.length);
  });

  it('wait for the new tempo between two of them, and there for the end of the echo', () => {
    const between = ins.filter(({ isBetween, from, bar }) => isBetween && from <= bar + 24);
    expect(between.length).toBeGreaterThan(20);
    const starts: number[] = [];
    for (const { layer, from, bar, after } of between) {
      const isBeat = layer === 'drums' || layer === 'shakers';
      expect(from - bar).toBeLessThanOrEqual(isBeat ? 8 : layer === 'voice' ? 28 : 16);
      const tempo = after.tempo.findLast((each) => each.beat <= from)!;
      if (!isBeat && tempo.beat > 0) starts.push(from - tempo.beat);
    }
    expect(starts.length).toBeGreaterThan(10);
    expect(Math.min(...starts)).toBe(8);
  });

  it('keep a layer in for 16 bars, unless the music moves on to where it does not fit', () => {
    let kept = 0;
    for (const { layer, from, heard, after, bar } of ins) {
      if (from > bar + 24) continue;
      const { sound } = heardAt(heard, from)[layer]!;
      // Bass and band change with the bed, but they stay.
      const isPart = layer === 'bass' || layer === 'band';
      const to = firstBeat(from, (at) => {
        const now = heardAt(heard, at)[layer]?.sound;
        const isRest = phraseAt(after, at).ending !== 'none' && now === undefined;
        return isRest && at > from ? false : isPart ? !now : now !== sound;
      });
      if (to - from >= 64) {
        kept++;
        continue;
      }
      const [chapter, last] = [chapterAt(after, from), chapterAt(after, to)];
      const isOldBed = !chapter.hand.beds.includes(lineAt(after, from).bed);
      expect(chapter !== last || isOldBed || isHinge(after, to)).toBe(true);
    }
    expect(kept).toBeGreaterThan(0.85 * ins.length);
  });
});

describe('a layer that was tapped in, and another tap before it is heard', () => {
  it('comes when it was due, for 1,000 pairs of taps', () => {
    const random = seededRandom(4);
    const late: string[] = [];
    let pairs = 0;
    for (const { evening, beat } of moments(1000, 70000, random)) {
      const [first, second] = [0, 1].map(() => PAD_LAYERS[Math.floor(6 * random())]!);
      const leads = ['riff', 'voice'];
      if (first === second || (leads.includes(first!) && leads.includes(second!))) continue;
      if (isIn(evening.state, first!, beat)) continue;
      evening.happens({ type: 'tap', tap: { type: 'layer', layer: first! } });
      const due = evening.state.asked.find(({ layer }) => layer === first)?.from;
      evening.goOn(0.3, 0.3);
      if (due === undefined || due <= momentOf(evening).beat) continue;
      evening.happens({ type: 'tap', tap: { type: 'layer', layer: second! } });
      pairs++;
      const hold = evening.state.holds.find(({ layer }) => layer === first)!;
      const from = firstBeat(due, (at) => isKept(hold, lineAt(evening.state, at).stack));
      // A voice only enters at some bars. One that had to be chosen anew can take up to 3 bars longer.
      if (from > due + (first === 'voice' ? 12 : 0)) late.push(`${first}: ${from - due} beats`);
    }
    expect(pairs).toBeGreaterThan(150);
    expect(late).toEqual([]);
  });
});

describe('a tap in the two beats of rest before a line', () => {
  const evenings = (seed: number) =>
    Array.from({ length: 20 }, (_, i) => {
      const evening = new FakeEvening({ pack, seed: seed + i, nights: [] });
      evening.start();
      return evening;
    });
  /** What the lines have before and after such a rest, at each of its beats. */
  const inRests = (ending: 'gap' | 'stop', seed: number) =>
    evenings(seed).flatMap((evening) => {
      const found = [];
      for (let end = 0; evening.nowS < 1500;) {
        const soonest = Math.max(end, momentOf(evening).beat + 2);
        const rest = phrasesOf(evening.state).find(
          (phrase) => phrase.ending === ending && phrase.from + phrase.beats > soonest,
        );
        if (!rest) {
          evening.goOn(10);
          continue;
        }
        end = rest.from + rest.beats;
        for (const at of [end - 2, end - 1]) {
          goUpTo(evening, at);
          const [before, after] = [at, end].map((beat) => lineAt(evening.state, beat).stack);
          found.push({ ...momentOf(evening), end, before: before!, after: after! });
        }
      }
      return found;
    });

  it('takes out a layer that would come back', () => {
    let count = 0;
    for (const { evening, beat, end, before, after } of inRests('gap', 500))
      for (const layer of ['drums', 'shakers'] as const) {
        const other = evening.fork();
        if (!before[layer] || !after[layer] || layer in soundingAt(other.state, beat)) continue;
        other.happens({ type: 'tap', tap: { type: 'layer', layer } });
        expect(other.state.holds).toContainEqual(expect.objectContaining({ layer, sound: null }));
        expect(other.state.clips.some((clip) => clip.layer === layer && clip.from >= end)).toBe(
          false,
        );
        count++;
      }
    expect(count).toBeGreaterThan(20);
  });

  it('brings a riff in on the line and not into the silence before it', () => {
    let count = 0;
    for (const { evening, beat, end, before, after } of inRests('stop', 600)) {
      const sound = before.riff;
      if (!sound || after.riff) continue;
      evening.happens({ type: 'tap', tap: { type: 'loop', sound } });
      if (!evening.state.asked.some(({ layer }) => layer === 'riff')) continue;
      const riffs = evening.state.clips.filter(({ layer, to }) => layer === 'riff' && to! > beat);
      for (const { from } of riffs) expect(from).toBeGreaterThanOrEqual(end);
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('a tap while the next chapter is written already', () => {
  it('leaves the hands of all styles as they are, so that no other files are fetched', () => {
    const openings = ({ places }: JamState) =>
      [...places].map(([style, hand]) => [style, openingOf(pack, hand)]);
    let count = 0;
    for (const { evening, now, beat } of moments(300, 60000, seededRandom(6))) {
      const { state } = evening;
      if (state.chapters.at(-1)!.from <= beat || state.chapters.at(-1)!.turn[0] <= now) continue;
      for (const layer of PAD_LAYERS) {
        const other = evening.fork();
        other.happens({ type: 'tap', tap: { type: 'layer', layer } });
        expect(openings(other.state)).toEqual(openings(state));
        count++;
      }
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('300 taps on styles at any moment', () => {
  const random = seededRandom(2);
  const tries = moments(300, 9000, random).flatMap((moment) => {
    const { beat, bar, now } = moment;
    const before = moment.evening.state;
    const style = STYLES[Math.floor(STYLES.length * random())]!;
    if (isComing(before, style, now)) return [];
    const heard = heardAfter(moment, { type: 'style', style }, 30);
    const after = moment.evening.state;
    const chapter = after.chapters.findLast((each) => each.from >= bar && each.from <= bar + 8)!;
    const isHinged = isHinge(before, bar - 1) || isHinge(before, bar);
    const isSameRoom = roomOf(before, bar - 1) === STYLE[style].room;
    return [{ style, beat, bar, before, after, heard, chapter, isHinged, isSameRoom }];
  });
  const near = tries.filter(({ isHinged, isSameRoom }) => !isHinged && isSameRoom);
  const far = tries.filter(({ isHinged, isSameRoom }) => !isHinged && !isSameRoom);
  const hasBed = (heard: Heard, at: Beat, bed: string) => {
    const { bass, band } = soundsAt(heard, at);
    const parts = bedOf(pack, bed);
    return isSame([bass, band], [parts.bass, parts.band]);
  };

  it('are taps of all kinds', () => {
    expect(near.length).toBeGreaterThan(60);
    expect(far.length).toBeGreaterThan(60);
    expect(tries.length - near.length - far.length).toBeGreaterThan(10);
  });

  it('always lead to the style, as one that was tapped', () => {
    for (const { chapter, style } of tries) expect(chapter).toMatchObject({ style, tapped: true });
  });

  it('bring its drums at the next bar line, and its whole band on the next line of 4 bars', () => {
    for (const { heard, bar, chapter } of near) {
      expect(chapter).toMatchObject({ way: 'now', from: bar });
      expect(soundsAt(heard, bar)['drums']).toBe(chapter.hand.drums[0]);
      const [bed] = chapter.hand.beds;
      expect(firstBeat(bar, (at) => hasBed(heard, at, bed!)) - bar).toBeLessThanOrEqual(12);
    }
  });

  it('bring another tempo after 2 bars in which the old band rings out, and its bed 2 bars later', () => {
    for (const { heard, bar, chapter } of far) {
      expect(chapter).toMatchObject({ way: 'hinge', from: bar + 8 });
      for (const at of [bar, bar + 7]) expect(soundsAt(heard, at)).not.toHaveProperty('drums');
      expect(soundsAt(heard, bar + 8)['drums']).toBe(chapter.hand.drums[0]);
      expect(firstBeat(bar, (at) => hasBed(heard, at, chapter.hand.beds[0]!))).toBe(bar + 16);
    }
  });

  it('never let two tempos sound at once', () => {
    for (const { heard, after, beat } of tries)
      for (let at = beat; at < beat + 48; at++)
        for (const id of Object.values(soundsAt(heard, at)))
          expect((pack.loops.get(id) ?? pack.effects.get(id))!.room).toBe(roomOf(after, at));
  });

  it('do nothing on a style that is on its way already', () => {
    const [moment] = moments(1, 77, random);
    const evening = moment!.evening;
    const style = evening.state.next.style;
    evening.happens({ type: 'tap', tap: { type: 'style', style } });
    const { state } = evening;
    expect(evening.happens({ type: 'tap', tap: { type: 'style', style } })).toBeNull();
    expect({ ...evening.state, taps: 0 }).toEqual({ ...state, taps: 0 });
  });
});

describe('taking out one layer after the other', () => {
  /** Until nothing is left that sounds. */
  function emptied(seed: number) {
    const evening = new FakeEvening({ pack, seed, nights: [] });
    evening.start();
    evening.goOn(20 + 7 * seed);
    let last = momentOf(evening);
    for (let i = 0; i < 12; i++) {
      last = momentOf(evening);
      const { stack } = lineAt(evening.state, last.beat);
      const layer = PAD_LAYERS.findLast((each) => stack[each]);
      if (!layer) break;
      evening.happens({ type: 'tap', tap: { type: 'layer', layer } });
      evening.goOn(0.05);
    }
    return { ...last, evening };
  }

  it.each([1, 2, 3, 4, 5, 6])(
    'ends in silence, and the drums are back 4 bars later, night %i',
    (seed) => {
      const { evening, beat } = emptied(seed);
      evening.goOn(20);
      const heard = heardIn(evening.scores);
      const layersAt = (at: Beat) =>
        Object.keys(soundsAt(heard, at)).filter((each) => each !== 'fx');
      const back = firstBeat(beat, (at) => layersAt(at).length > 0);
      expect(back % 4).toBe(0);
      expect(back - beat).toBeGreaterThan(8);
      expect(back - beat).toBeLessThanOrEqual(16);
      expect(layersAt(back)).toEqual(['drums']);
    },
  );
});

describe('drums that came back by themselves', () => {
  it('stay when the only other layer is taken out', () => {
    const evening = new FakeEvening({ pack, seed: 1, nights: [] });
    evening.start();
    evening.goOn(30);
    const { beat } = momentOf(evening);
    const { hand } = chapterAt(evening.state, beat);
    const [bed] = hand.beds;
    const drums = hand.drums[0]!;
    const { band } = bedOf(pack, bed);
    const lines = evening.state.lines.map((line) => ({ ...line, bed, stack: { drums, band } }));
    const outs = PAD_LAYERS.filter((layer) => layer !== 'band');
    const holds = outs.map((layer) => ({ layer, sound: null, until: beat + 60 }));
    evening.state = { ...evening.state, lines, holds };
    evening.happens({ type: 'tap', tap: { type: 'layer', layer: 'band' } });
    expect(lineAt(evening.state, beat).stack).toEqual({ drums });
  });
});

describe('taking out the bass while only a voice sounds with it, which soon has to rest', () => {
  const layersAt = (state: JamState, beat: Beat) =>
    Object.keys(lineAt(state, beat).stack).toSorted();

  /** Nothing in the nights that never come to this. */
  function almostEmptied(seed: number): readonly FakeEvening[] {
    const evening = new FakeEvening({ pack, seed, nights: [] });
    evening.start();
    while (evening.nowS < 300 && !lineAt(evening.state, momentOf(evening).beat).stack.voice)
      evening.goOn(1, 1);
    for (const layer of ['drums', 'shakers', 'band'] as const)
      if (isIn(evening.state, layer, momentOf(evening).beat))
        evening.happens({ type: 'tap', tap: { type: 'layer', layer } });
    // A riff that is silent cannot be tapped away while a voice sings, so it was tapped away before.
    const { beat: until } = momentOf(evening);
    const out = { layer: 'riff', sound: null, until: until + 128 } as const;
    evening.state = { ...evening.state, holds: [...evening.state.holds, out] };
    for (let i = 0; i < 80; i++) {
      const { beat } = momentOf(evening);
      const { lines } = evening.state;
      const following = lines.find(({ from }) => from > beat);
      const isIt = layersAt(evening.state, beat).join() === 'bass,voice';
      if (isIt && following && layersAt(evening.state, following.from).join() === 'bass')
        return [evening];
      evening.goOn(0.5, 0.5);
    }
    return [];
  }

  it('brings something else in when the voice ends', () => {
    const evenings = Array.from({ length: 60 }, (_, seed) => almostEmptied(seed)).flat();
    expect(evenings.length).toBeGreaterThan(3);
    for (const evening of evenings) {
      const { beat } = momentOf(evening);
      evening.happens({ type: 'tap', tap: { type: 'layer', layer: 'bass' } });
      const { state } = evening;
      for (let at = beat; at < state.writtenTo; at++) expect(layersAt(state, at)).not.toEqual([]);
    }
  });
});

/** Some loops are not decoded, although the Mac has them. */
class SlowEvening extends FakeEvening {
  missing: ReadonlySet<string> = new Set();
  override get ready() {
    return new Set([...this.everything].filter((id) => !this.missing.has(id)));
  }
}

describe('a tap whose loops are not decoded', () => {
  function slowly(seed = 3) {
    const evening = new SlowEvening({ pack, seed, nights: [] });
    evening.start();
    evening.goOn(30);
    const now = evening.state.chapters.at(-1)!.style;
    const style = STYLES.find((each) => each !== now && STYLE[each].room === STYLE[now].room)!;
    const sounds = openingOf(pack, evening.state.places.get(style)!);
    evening.missing = new Set(sounds);
    return { evening, style, now, sounds, tap: { type: 'style', style } as const };
  }

  it('waits while the old style plays on, and names what it needs', () => {
    const { evening, tap, now, sounds } = slowly();
    evening.happens({ type: 'tap', tap });
    expect(evening.state.waiting).toMatchObject([{ tap, sounds }]);
    expect(wantsOf(evening.state, evening.nowFrame)).toEqual(expect.arrayContaining([...sounds]));
    evening.goOn(3);
    expect(chapterAt(evening.state, momentOf(evening).beat).style).toBe(now);
  });

  it('counts on the first bar line after they are there', () => {
    const { evening, tap, style } = slowly();
    evening.happens({ type: 'tap', tap });
    evening.goOn(3);
    evening.missing = new Set();
    const { bar } = momentOf(evening);
    evening.happens({ type: 'tick' });
    expect(evening.state.waiting).toEqual([]);
    expect(evening.state.chapters.at(-1)).toMatchObject({ style, from: bar, tapped: true });
  });

  it('keeps the loops that it waits for, whatever else is tapped', () => {
    let count = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { evening, tap, sounds } = slowly(seed);
      evening.happens({ type: 'tap', tap });
      // Up to where the DJ goes to this style anyway. Before that, new hands are dealt to every style.
      for (let i = 0; i < 40 && evening.state.waiting.length; i++, count++) {
        expect(evening.state.waiting).toMatchObject([{ tap, sounds }]);
        evening.goOn(5);
        evening.happens({ type: 'tap', tap: { type: 'layer', layer: 'shakers' } });
      }
    }
    expect(count).toBeGreaterThan(300);
  });

  it('gives way to a tap on another style', () => {
    const { evening, tap, style } = slowly();
    evening.happens({ type: 'tap', tap });
    const other = STYLES.find((each) => each !== style && STYLE[each].room === STYLE[style].room)!;
    evening.missing = new Set([
      ...evening.missing,
      ...openingOf(pack, evening.state.places.get(other)!),
    ]);
    evening.happens({ type: 'tap', tap: { type: 'style', style: other } });
    expect(evening.state.waiting.map((wait) => wait.tap)).toEqual([
      { type: 'style', style: other },
    ]);
  });

  it('is taken back by a second tap on the same layer', () => {
    const { evening } = slowly();
    const { stack } = lineAt(evening.state, momentOf(evening).beat);
    evening.missing = new Set(
      [...pack.loops.keys()].filter((id) => pack.loops.get(id)!.layer === 'riff'),
    );
    if (stack.riff) evening.happens({ type: 'tap', tap: { type: 'layer', layer: 'riff' } });
    const tap = { type: 'layer', layer: 'riff' } as const;
    evening.happens({ type: 'tap', tap });
    expect(evening.state.waiting).toMatchObject([{ tap }]);
    evening.happens({ type: 'tap', tap });
    expect(evening.state.waiting).toEqual([]);
  });
});

describe('200 taps on Drop at any moment', () => {
  const random = seededRandom(3);
  const tries = moments(200, 20000, random).flatMap((moment) => {
    const { beat, bar } = moment;
    const before = moment.evening.state;
    if (phraseAt(before, beat).kind === 'break') return [];
    const isBetween = isHinge(before, bar - 1) || isHinge(before, bar);
    const heard = heardAfter(moment, { type: 'drop' }, 30);
    return [{ bar, heard, isBetween, before, after: moment.evening.state }];
  });
  const usual = tries.filter(({ isBetween }) => !isBetween);

  it('leave the band and a riff from the next bar line on, for 4 to 7 bars', () => {
    expect(usual.length).toBeGreaterThan(100);
    for (const { bar, heard, after, before } of usual) {
      const drop = phraseAt(after, bar);
      expect(drop).toMatchObject({ kind: 'break', from: bar, ending: 'stop' });
      expect([16, 20, 24, 28]).toContain(drop.beats);
      for (let at = bar; at < bar + drop.beats - 2; at++) {
        const { band, shakers, riff, fx: _, ...others } = soundsAt(heard, at);
        expect(others).toEqual({});
        expect(band ?? shakers).toBeDefined();
        // Every hand has a riff for each of its bands.
        if (band) expect(riff).toBeDefined();
        if (lineAt(before, bar - 1).stack.band) expect(band).toBeDefined();
      }
    }
  });

  it('bring everything back at once after two beats of air, with a hit', () => {
    for (const { bar, heard, after } of usual) {
      const at = bar + phraseAt(after, bar).beats;
      expect(phraseAt(after, at)).toMatchObject({ kind: 'peak', from: at });
      const { fx: rise, ...rest } = soundsAt(heard, at - 1);
      expect(rest).toEqual({});
      expect(pack.effects.get(rise!)!.kind).toBe('rise');
      const { drums, bass, band, fx } = soundsAt(heard, at);
      expect([drums, bass, band]).not.toContain(undefined);
      expect(pack.effects.get(fx!)!.kind).toBe('hit');
    }
  });

  it('wait for the new tempo between two of them', () => {
    for (const { bar, after } of tries.filter(({ isBetween }) => isBetween))
      expect(
        phraseAt(after, bar + 8).kind === 'break' || phraseAt(after, bar).kind === 'break',
      ).toBe(true);
  });

  it('bring a style that was tapped just before', () => {
    const evening = new FakeEvening({ pack, seed: 5, nights: [] });
    evening.start();
    evening.goOn(20);
    const now = evening.state.chapters.at(-1)!.style;
    const style = STYLES.find((each) => each !== now && STYLE[each].room === STYLE[now].room)!;
    evening.happens({ type: 'tap', tap: { type: 'style', style } });
    const { bar } = momentOf(evening);
    evening.happens({ type: 'tap', tap: { type: 'drop' } });
    const drop = phraseAt(evening.state, bar);
    expect(drop.kind).toBe('break');
    expect(evening.state.chapters.at(-1)).toMatchObject({
      style,
      way: 'drop',
      from: bar + drop.beats,
    });
  });
});

describe('200 taps on Guest at any moment', () => {
  const random = seededRandom(4);
  const tries = moments(200, 30000, random).map((moment) => {
    const { bar, beat } = moment;
    const before = moment.evening.state;
    const isStranger = (state: JamState, at: Beat, id: string | undefined) =>
      id !== undefined && pack.loops.get(id)!.style !== chapterAt(state, at).style;
    const { voice, riff } = lineAt(before, beat).stack;
    const wasHere = isStranger(before, beat, voice) || isStranger(before, beat, riff);
    const isBetween = isHinge(before, bar - 1) || isHinge(before, bar) || isEchoing(before, bar);
    const heard = heardAfter(moment, { type: 'guest' }, 60);
    const after = moment.evening.state;
    const isHere = (at: Beat) => {
      const { voice: singer, riff: player } = soundsAt(heard, at);
      return isStranger(after, at, singer) || isStranger(after, at, player);
    };
    return { bar, beat, wasHere, isBetween, isHere, after };
  });

  it('bring a voice or a riff of another style within 4 bars, for 8 bars at least', () => {
    const calls = tries.filter(({ wasHere, isBetween }) => !wasHere && !isBetween);
    expect(calls.length).toBeGreaterThan(60);
    let answered = 0;
    for (const { bar, isHere, after } of calls) {
      const from = firstBeat(bar, isHere);
      if (from > bar + 12) continue;
      answered++;
      const to = firstBeat(from, (at) => !isHere(at) && phraseAt(after, at).ending === 'none');
      const isMoved = chapterAt(after, to) !== chapterAt(after, from) || isHinge(after, to);
      if (!isMoved) expect(to - from).toBeGreaterThanOrEqual(30);
    }
    expect(answered).toBeGreaterThan(0.9 * calls.length);
  });

  it('send one away that is there already', () => {
    const goodbyes = tries.filter(({ wasHere }) => wasHere);
    expect(goodbyes.length).toBeGreaterThan(10);
    for (const { beat, isHere } of goodbyes) expect(isHere(beat)).toBe(false);
  });
});

describe('Guest, tapped one bar before the tempo changes', () => {
  it('comes after the echo of the old key', () => {
    let [count, answered] = [0, 0];
    for (let seed = 1; seed <= 30; seed++) {
      const evening = new FakeEvening({ pack, seed, nights: [] });
      evening.start();
      while (evening.nowS < 1500) {
        const { bar: soonest } = momentOf(evening);
        const hinge = phrasesOf(evening.state).find(
          ({ kind, from }) => kind === 'hinge' && from - 4 > soonest,
        );
        if (!hinge) {
          evening.goOn(10);
          continue;
        }
        goUpTo(evening, hinge.from - 4);
        const { bar } = momentOf(evening);
        const other = evening.fork();
        other.happens({ type: 'tap', tap: { type: 'guest' } });
        count++;
        const from = other.state.asked.find(({ tap }) => tap.type === 'guest')?.from;
        if (from === undefined) continue;
        answered++;
        expect(from === bar || from >= hinge.from + hinge.beats + 8, `${bar}: ${from}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(40);
    expect(answered).toBeGreaterThan(0.8 * count);
  });
});

describe('a tap on a loop in the grid', () => {
  const random = seededRandom(5);
  const layers = ['riff', 'voice', 'bass', 'band'] as const;
  const tries = moments(300, 40000, random).flatMap((moment) => {
    const { beat, bar } = moment;
    const before = moment.evening.state;
    if (isHinge(before, bar - 1) || isHinge(before, bar) || isEchoing(before, bar)) return [];
    const { hand, style } = chapterAt(before, bar);
    const layer = layers[Math.floor(4 * random())]!;
    const own = { riff: hand.riffs, voice: hand.voices };
    const parts = hand.beds.map((bed) => bedOf(pack, bed));
    const sound = { ...own, bass: parts.map((x) => x.bass), band: parts.map((x) => x.band) }[
      layer
    ].at(-1);
    if (!sound || isIn(before, layer, beat)) return [];
    const heard = heardAfter(moment, { type: 'loop', sound }, 30);
    const after = moment.evening.state;
    return [{ layer, sound, bar, heard, after, style }];
  });

  it('brings exactly this one, and the bed that it fits', () => {
    expect(tries.length).toBeGreaterThan(80);
    let answered = 0;
    for (const { layer, sound, bar, heard, after } of tries) {
      const from = firstBeat(bar, (at) => soundsAt(heard, at)[layer] === sound);
      if (from > bar + 12) continue;
      answered++;
      const { bed } = lineAt(after, from);
      if (layer === 'riff' || layer === 'voice') expect(fitsOver(pack, sound, bed)).toBe(true);
      else expect(bedOf(pack, bed)[layer]).toBe(sound);
    }
    expect(answered).toBeGreaterThan(0.9 * tries.length);
  });
});

describe('the riser of a change of tempo', () => {
  /** Those that have not begun yet. A break has one too. */
  const risersOf = ({ gestures }: JamState, now: Beat) =>
    gestures.filter(({ lanes, at }) => 'hpf' in lanes && at >= now);
  const farFrom = (style: string) =>
    STYLES.filter((each) => STYLE[each].room !== STYLE[style as keyof typeof STYLE].room);

  it('goes with it when the listener thinks better of it within the bar', () => {
    const random = seededRandom(8);
    let count = 0;
    for (const { evening, bar } of moments(300, 80000, random)) {
      const here = chapterAt(evening.state, bar).style;
      if (isHinge(evening.state, bar) || isHinge(evening.state, bar - 1)) continue;
      const near = STYLES.filter((each) => STYLE[each].room === STYLE[here].room);
      const [far, back] = [farFrom(here)[0]!, near[Math.floor(near.length * random())]!];
      evening.happens({ type: 'tap', tap: { type: 'style', style: far } });
      evening.goOn(0.2, 0.2);
      if (momentOf(evening).bar !== bar) continue;
      expect(risersOf(evening.state, bar)).toMatchObject([{ at: bar }]);
      evening.happens({ type: 'tap', tap: { type: 'style', style: back } });
      if (isHinge(evening.state, bar)) continue;
      expect(risersOf(evening.state, bar)).toEqual([]);
      count++;
    }
    expect(count).toBeGreaterThan(50);
  });

  it('moves with it when Mix Next brings it forward', () => {
    let count = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const evening = new FakeEvening({ pack, seed, nights: [] });
      evening.start();
      const next = () => {
        const { now } = momentOf(evening);
        return phrasesOf(evening.state).find(({ kind, from }) => kind === 'hinge' && from > now);
      };
      const isNear = () => (next()?.from ?? Infinity) - momentOf(evening).bar <= 4;
      while (!isNear() && evening.nowS < 900) evening.goOn(1, 1);
      if (!isNear() || momentOf(evening).bar >= next()!.from) continue;
      evening.happens({ type: 'tap', tap: { type: 'next' } });
      const { now } = momentOf(evening);
      expect(risersOf(evening.state, now)).toMatchObject([{ at: next()!.from }]);
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('a bed that was tapped in', () => {
  const nights = Array.from({ length: 12 }, (_, i) => {
    const evening = new FakeEvening({ pack, seed: 90 + i, nights: [] });
    evening.start();
    return evening;
  });
  /** Half an hour in which the listener does this again as soon as it is over. */
  const listenedTo = (evening: FakeEvening, layers: readonly PadLayer[], isWished: boolean) => {
    while (evening.nowS < 1800) {
      const { beat } = momentOf(evening);
      // Taps in the echo itself are another matter: then something has to sound at once.
      const isNearChange = [0, 8, 16].some((ahead) => isEchoing(evening.state, beat + ahead));
      for (const layer of layers) {
        const isHeld = evening.state.holds.some(
          (hold) => hold.layer === layer && hold.until > beat,
        );
        const isRight = isIn(evening.state, layer, beat) === isWished;
        if (isNearChange || (isHeld && isRight)) continue;
        evening.happens({ type: 'tap', tap: { type: 'layer', layer } });
        // Out and in again: only so the DJ knows that it is wanted.
        if (isRight) evening.happens({ type: 'tap', tap: { type: 'layer', layer } });
      }
      evening.goOn(5);
    }
    return nightFrom(evening, 29);
  };
  const changes = (night: ReturnType<typeof nightFrom>) => night.heard.tempo.length - 1;

  it.each([
    ['bass and band are held', ['bass', 'band'], true],
    ['drums and shakers are out', ['drums', 'shakers'], false],
  ] as const)('never plays over the echo of the old key while %s', (_, layers, isWished) => {
    const heard = nights.map((night) => listenedTo(night.fork(), layers, isWished));
    expect(heard.reduce((sum, night) => sum + changes(night), 0)).toBeGreaterThan(20);
    expect(heard.flatMap(newKeysOverEcho)).toEqual([]);
  });
});

describe('Mix Next', () => {
  it('goes to the planned style now, like a tap on it', () => {
    const evening = new FakeEvening({ pack, seed: 8, nights: [] });
    evening.start();
    evening.goOn(20);
    const { style } = evening.state.next;
    const other = evening.fork();
    evening.happens({ type: 'tap', tap: { type: 'next' } });
    other.happens({ type: 'tap', tap: { type: 'style', style } });
    expect(evening.scores).toEqual(other.scores);
    expect(evening.state.chapters.at(-1)).toMatchObject({ style, tapped: true });
  });
});

describe('the same evening twice', () => {
  /** Ten minutes with the taps of one listener. */
  function listenedTo(seed: number) {
    const random = seededRandom(seed);
    const evening = new FakeEvening({ pack, seed, nights: [] });
    evening.start();
    while (evening.nowS < 600) {
      evening.goOn(20 * random());
      evening.happens({ type: 'tap', tap: anyTap(evening.state, random) });
    }
    return evening;
  }

  it('gives the same scores for the same seed and the same taps', () => {
    expect(listenedTo(6).scores).toEqual(listenedTo(6).scores);
    expect(listenedTo(7).scores).not.toEqual(listenedTo(6).scores);
  });

  it('changes nothing before the beat on which a tap counts, for 1,000 taps', () => {
    const random = seededRandom(6);
    for (const { evening, beat, bar, now } of moments(1000, 50000, random)) {
      const tap = anyTap(evening.state, random);
      const before = heardIn(evening.scores);
      const after = heardAfter({ evening, beat, bar, now }, tap, 0);
      // All but single layers and loops wait for the bar line. A guest that leaves does not.
      const line = ['style', 'next', 'drop'].includes(tap.type) ? bar : beat;
      for (let at = Math.max(0, beat - 40); at < line; at++)
        expect(soundsAt(after, at)).toEqual(soundsAt(before, at));
      for (const each of before.tempo)
        if (each.beat < line) expect(after.tempo).toContainEqual(each);
    }
  });
});
