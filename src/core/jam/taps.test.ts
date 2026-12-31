// Taps at any moment, judged by the scores alone, so by what a listener would hear: what every tap has to keep, the loops
// that a pad offers, and taps whose loops are not there yet. Layers, Drop and Guest have files of their own.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { chapterAt, lineAt } from './course.ts';
import { anyTap, FakeEvening } from './fake-evening.ts';
import {
  firstBeat,
  heardAfter,
  isBetween,
  momentOf,
  moments,
  playing,
  SlowEvening,
  soundsAt,
} from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { bedOf, fitsOver } from './hand.ts';
import { canBringIn, loopsFor, wantsOf } from './jam.ts';
import { isInBed, PAD_LAYERS } from './loops.ts';
import { heardIn } from './measures.ts';
import { isIn } from './taps.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });
const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), 0);

describe('the same evening twice', () => {
  /** Ten minutes with the taps of one listener. */
  function listenedTo(seed: number) {
    const random = seededRandom(seed);
    const evening = new FakeEvening(night(seed));
    evening.start();
    while (evening.nowS < 600) {
      evening.goOn(20 * random());
      evening.tap(anyTap(evening.state, random));
    }
    return evening;
  }

  it('gives the same scores for the same seed and the same taps', () => {
    expect(listenedTo(6).scores).toEqual(listenedTo(6).scores);
    expect(listenedTo(7).scores).not.toEqual(listenedTo(6).scores);
  });

  it('changes nothing before the beat on which a tap counts, for 1,000 taps', () => {
    const random = seededRandom(6);
    for (const moment of moments(night(50000), 1000, random)) {
      const { evening, beat, bar } = moment;
      const tap = anyTap(evening.state, random);
      const before = heardIn(evening.scores);
      const after = heardAfter(moment, tap, 0);
      const line = tap.type === 'drop' ? bar : beat;
      for (let at = Math.max(0, beat - 40); at < line; at++)
        expect(soundsAt(after, at)).toEqual(soundsAt(before, at));
      for (const each of before.tempo)
        if (each.beat < line) expect(after.tempo).toContainEqual(each);
    }
  });
});

describe('the grid with the loops of a layer', () => {
  const random = seededRandom(5);
  const rows = moments(night(40000), 300, random).flatMap((moment) => {
    const { bar, evening } = moment;
    if (isBetween(evening.state, bar)) return [];
    const layer = PAD_LAYERS[Math.floor(PAD_LAYERS.length * random())]!;
    return [{ moment, layer, row: loopsFor(evening.state, layer, moment, evening) }];
  });

  it('has the hand first, what sounds, and up to six more of the same style', () => {
    expect(rows.length).toBeGreaterThan(200);
    const others: number[] = [];
    for (const { moment, layer, row } of rows) {
      const { state } = moment.evening;
      const { hand, style } = chapterAt(state, moment.beat);
      const own = new Set(
        isInBed(layer) ? hand.beds.map((bed) => bedOf(pack, bed)[layer]) : hand[layer],
      );
      expect(new Set(row).size).toBe(row.length);
      expect(new Set(row.slice(0, own.size))).toEqual(own);
      const sound = lineAt(state, moment.beat).stack[layer];
      if (sound) expect(row).toContain(sound);
      const more = row.filter((id) => !own.has(id) && id !== sound);
      others.push(more.length);
      for (const id of more) {
        expect(pack.loops.get(id)).toMatchObject({ layer, style });
        expect(canBringIn(state, { type: 'loop', sound: id }, moment.evening, moment)).toBe(true);
      }
    }
    expect(most(others)).toBe(6);
  });

  it('brings in exactly the one that is tapped, and the bed that it fits', () => {
    let [count, answered] = [0, 0];
    for (const { moment, layer, row } of rows) {
      const { bar, beat, evening } = moment;
      const sound = row.at(-1);
      if (!sound || lineAt(evening.state, beat).stack[layer] === sound) continue;
      if (evening.state.asked.length) continue;
      count++;
      // On a copy: the other tests of the grid look at the same moments, in any order.
      const tapped = evening.fork();
      const heard = heardAfter({ ...moment, evening: tapped }, { type: 'loop', sound }, 30);
      const from = firstBeat(bar, (at) => soundsAt(heard, at)[layer] === sound);
      if (from > bar + 12) continue;
      answered++;
      const { bed } = lineAt(tapped.state, from);
      if (isInBed(layer)) expect(bedOf(pack, bed)[layer]).toBe(sound);
      else expect(fitsOver(pack, sound, bed)).toBe(true);
    }
    expect(count).toBeGreaterThan(120);
    expect(answered).toBeGreaterThan(0.95 * count);
  });

  it('keeps its order while nothing changes', () => {
    const evening = new FakeEvening(night(3));
    evening.start();
    evening.goOn(40);
    const moment = momentOf(evening);
    const row = () => loopsFor(evening.state, 'kick', momentOf(evening), evening);
    const before = row();
    evening.tap({ type: 'browse', step: 1 });
    expect(row()).toEqual(before);
    expect(moment.beat).toBeGreaterThan(0);
  });
});

describe('a tap whose loops are not decoded', () => {
  /** The riff is out, and none is decoded. */
  function slowly(seed: number) {
    const evening = new SlowEvening(night(seed));
    evening.start();
    evening.goOn(30);
    while (lineAt(evening.state, momentOf(evening).beat).stack.riff) evening.goOn(5);
    const riffs = [...pack.loops.values()].filter(({ layer }) => layer === 'riff');
    evening.missing = new Set(riffs.map(({ id }) => id));
    return { evening, tap: { type: 'layer', layer: 'riff' } as const };
  }

  it('waits while the music plays on, and names what it needs', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    const [wait] = evening.state.waiting;
    expect(wait).toMatchObject({ tap });
    expect(wait!.sounds.length).toBeGreaterThan(0);
    expect(wantsOf(evening.state, evening.nowFrame)).toEqual(
      expect.arrayContaining([...wait!.sounds]),
    );
    evening.goOn(3);
    expect(isIn(evening.state, 'riff', momentOf(evening).beat)).toBe(false);
  });

  it('counts on a bar line soon after they are there', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    const { sounds } = evening.state.waiting[0]!;
    evening.goOn(3);
    evening.missing = new Set();
    const { bar } = momentOf(evening);
    evening.happens({ type: 'tick' });
    expect(evening.state.waiting).toEqual([]);
    const { from, sound } = evening.state.clips.find((clip) => clip.layer === 'riff')!;
    expect(from % 4).toBe(0);
    expect(from - bar).toBeLessThanOrEqual(12);
    expect(sounds).toContain(sound);
  });

  it('is taken back by a second tap on the same layer', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    evening.tap(tap);
    expect(evening.state.waiting).toEqual([]);
  });

  it('goes on waiting while the next variation is changed', () => {
    const { evening, tap } = slowly(3);
    evening.tap(tap);
    evening.tap({ type: 'browse', step: 1 });
    evening.tap({ type: 'lock', styles: [playing(evening).style] });
    expect(evening.state.waiting).toMatchObject([{ tap }]);
  });
});
