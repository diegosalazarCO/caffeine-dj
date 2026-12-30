// Taps that take a layer out or bring it in, at any moment: in a break, between two tempos, in the middle of a change and
// right after other taps. Each one is judged by the scores alone, so by what a listener would hear. Where little is left
// to sound: `taps-silence.test.ts`.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { chapterAt, lineAt, phraseAt } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import {
  firstBeat,
  heardAfter,
  isBetween,
  isHinge,
  momentOf,
  moments,
  soundsAt,
} from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { type JamState } from './jam.ts';
import { isDrum, isInBed, PAD_LAYERS, type PadLayer } from './loops.ts';
import { heardAt, newKeysOverEcho, nightFrom } from './measures.ts';
import type { Beat } from './score.ts';
import { isKept } from './stacks.ts';
import { isIn } from './taps.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });
const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), 0);

describe('1,100 taps on layers at any moment', () => {
  const random = seededRandom(1);
  // Changes of tempo are rare, so a part of them is between genres that have none in common.
  const [any, far] = [night(100), { ...night(2000), locked: ['metal', 'cumbia'] as const }];
  const all = [...moments(any, 800, random), ...moments(far, 300, random)];
  const tries = all.map((moment) => {
    const { beat, bar } = moment;
    const layer = PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!;
    const before = moment.evening.state;
    const wasIn = isIn(before, layer, beat);
    const heard = heardAfter(moment, { type: 'layer', layer }, 75);
    const after = moment.evening.state;
    const isHeard = (at: Beat) => heardAt(heard, at)[layer] !== undefined;
    // A layer that rests before a drop comes back with it, so the rest of a tapped layer is counted from its first beat.
    const from = firstBeat(beat, isHeard);
    const isAway = isBetween(before, bar);
    return { layer, wasIn, beat, bar, before, after, heard, isHeard, from, isAway };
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
      expect(['kick', 'snare', 'hats']).toContain(layer);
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

  it('bring in drums, bass and band every time, and a riff or a voice where one fits', () => {
    const missing = ins.filter(({ from, bar }) => from > bar + 24);
    const others = missing.filter(({ layer }) => layer !== 'riff' && layer !== 'voice');
    expect(others.map(({ layer }) => layer)).toEqual([]);
    expect(missing.length).toBeLessThan(0.05 * ins.length);
  });

  it('bring in a layer at the next bar line, and a voice or a riff within 3 bars more', () => {
    const quick = ins.filter(({ isAway, from, bar }) => !isAway && from <= bar + 24);
    const waitsOf = (...layers: readonly string[]) =>
      quick.filter(({ layer }) => layers.includes(layer)).map(({ from, bar }) => from - bar);
    expect(most(waitsOf('kick', 'snare', 'hats', 'perc', 'bass', 'band'))).toBe(0);
    expect(most(waitsOf('voice'))).toBeLessThanOrEqual(12);
    // Only while an old bed still plays on for a moment and no riff fits both.
    const riffs = waitsOf('riff');
    expect(most(riffs)).toBeLessThanOrEqual(12);
    expect(riffs.filter((wait) => wait > 0).length).toBeLessThan(0.1 * riffs.length);
  });

  it('wait for the new tempo between two of them, and there for the end of the echo', () => {
    const between = ins.filter(({ isAway, from, bar }) => isAway && from <= bar + 24);
    expect(between.length).toBeGreaterThan(8);
    const starts: number[] = [];
    for (const { layer, from, bar, after } of between) {
      expect(from - bar).toBeLessThanOrEqual(isDrum(layer) ? 8 : layer === 'voice' ? 28 : 16);
      const tempo = after.tempo.findLast((each) => each.beat <= from)!;
      if (isDrum(layer) || tempo.beat === 0) continue;
      const wait = from - tempo.beat;
      starts.push(wait);
      if (phraseAt(after, tempo.beat - 1).ending === 'throw')
        expect(wait).toBeGreaterThanOrEqual(8);
    }
    expect(starts.length).toBeGreaterThan(4);
    // Without a throw at the end of the old tempo nothing rings on, and there is nothing to wait for.
    expect(Math.min(...starts)).toBe(0);
  });

  it('keep a layer in for 16 bars, unless the music moves on to where it does not fit', () => {
    let kept = 0;
    for (const { layer, from, heard, after, bar } of ins) {
      if (from > bar + 24) continue;
      const { sound } = heardAt(heard, from)[layer]!;
      // Bass and band change with the bed, but they stay.
      const to = firstBeat(from, (at) => {
        const now = heardAt(heard, at)[layer]?.sound;
        const isRest = phraseAt(after, at).ending !== 'none' && now === undefined;
        return isRest && at > from ? false : isInBed(layer) ? !now : now !== sound;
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
  it('comes when it was due, for 1,200 pairs of taps', () => {
    const random = seededRandom(4);
    const late: string[] = [];
    let pairs = 0;
    for (const { evening, beat } of moments(night(70000), 1200, random)) {
      const [first, second] = [0, 1].map(
        () => PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!,
      );
      const leads = ['riff', 'voice'];
      if (first === second || (leads.includes(first!) && leads.includes(second!))) continue;
      if (isIn(evening.state, first!, beat)) continue;
      evening.tap({ type: 'layer', layer: first! });
      const due = evening.state.asked.find(({ layer }) => layer === first)?.from;
      evening.goOn(0.3, 0.3);
      if (due === undefined || due <= momentOf(evening).beat) continue;
      evening.tap({ type: 'layer', layer: second! });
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

describe('a bed that was tapped in', () => {
  const nights = Array.from({ length: 15 }, (_, i) => {
    const evening = new FakeEvening(night(90 + i));
    evening.start();
    return evening;
  });
  /** Half an hour in which the listener does this again as soon as it is over. */
  const listenedTo = (evening: FakeEvening, layers: readonly PadLayer[], isWished: boolean) => {
    while (evening.nowS < 1800) {
      const { beat } = momentOf(evening);
      // Taps in the echo itself are another matter: then something has to sound at once.
      const isNearChange = [0, 8, 16].some((ahead) => isBetween(evening.state, beat + ahead));
      for (const layer of layers) {
        const isHeld = evening.state.holds.some(
          (hold) => hold.layer === layer && hold.until > beat,
        );
        const isRight = isIn(evening.state, layer, beat) === isWished;
        if (isNearChange || (isHeld && isRight)) continue;
        evening.tap({ type: 'layer', layer });
        // Out and in again: only so the DJ knows that it is wanted.
        if (isRight) evening.tap({ type: 'layer', layer });
      }
      evening.goOn(5);
    }
    return nightFrom(evening, 29);
  };
  const changes = (night: ReturnType<typeof nightFrom>) => night.heard.tempo.length - 1;

  it.each([
    ['bass and band are held', ['bass', 'band'], true],
    ['all drums are out', ['kick', 'snare', 'hats', 'perc'], false],
  ] as const)('never plays over the echo of the old key while %s', (_, layers, isWished) => {
    const heard = nights.map((night) => listenedTo(night.fork(), layers, isWished));
    expect(heard.reduce((sum, night) => sum + changes(night), 0)).toBeGreaterThan(20);
    expect(heard.flatMap(newKeysOverEcho)).toEqual([]);
  });
});
