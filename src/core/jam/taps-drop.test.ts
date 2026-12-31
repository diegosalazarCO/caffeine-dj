// Taps on Drop at any moment, judged by the scores alone, so by what a listener would hear.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { chapterAt, lineAt, phraseAt, phrasesOf } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import {
  goUpTo,
  heardAfter,
  isHinge,
  momentOf,
  moments,
  SlowEvening,
  soundsAt,
} from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { soundsOf } from './hand.ts';
import { nextVariation } from './jam.ts';
import { isIn } from './taps.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });

describe('200 taps on Drop at any moment', () => {
  const random = seededRandom(3);
  const tries = moments(night(20000), 200, random).flatMap((moment) => {
    const { beat, bar } = moment;
    const before = moment.evening.state;
    if (phraseAt(before, beat).kind === 'break') return [];
    // The first beat of a hinge is a bar line like any other: nothing of the new tempo is heard yet.
    const isAway = isHinge(before, Math.max(0, bar - 1));
    const heard = heardAfter(moment, { type: 'drop' }, 30);
    return [{ bar, heard, isAway, before, after: moment.evening.state }];
  });
  const usual = tries.filter(({ isAway }) => !isAway);

  it('leave the band with a riff or percussion from the next bar line on, for 4 to 7 bars', () => {
    expect(usual.length).toBeGreaterThan(100);
    for (const { bar, heard, after, before } of usual) {
      const drop = phraseAt(after, bar);
      expect(drop).toMatchObject({ kind: 'break', from: bar, ending: 'stop' });
      expect([16, 20, 24, 28]).toContain(drop.beats);
      for (let at = bar; at < bar + drop.beats - 2; at++) {
        const { band, hats, riff, perc, fx: _, ...others } = soundsAt(heard, at);
        expect(others).toEqual({});
        expect(band ?? hats ?? perc).toBeDefined();
        // The percussion is there where no riff fits.
        expect(riff && perc).toBeUndefined();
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
      const { kick, hats, bass, band, fx } = soundsAt(heard, at);
      expect([kick, hats, bass, band]).not.toContain(undefined);
      expect(pack.effects.get(fx!)!.kind).toBe('hit');
    }
  });

  it('wait for the new tempo between two of them', () => {
    for (const { bar, after } of tries.filter(({ isAway }) => isAway))
      expect(
        phraseAt(after, bar + 8).kind === 'break' || phraseAt(after, bar).kind === 'break',
      ).toBe(true);
  });

  it('bring the next variation when that was to come meanwhile', () => {
    let count = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      evening.goOn(20);
      const [first, second] = [evening.state.chapters[0]!, nextVariation(evening.state, 0)];
      const line = second.from;
      goUpTo(evening, line - 7);
      if (second.style !== first.style || phraseAt(evening.state, line - 7).kind === 'break')
        continue;
      evening.tap({ type: 'drop' });
      const drop = phraseAt(evening.state, line - 4);
      expect(drop).toMatchObject({ kind: 'break', from: line - 4 });
      expect(evening.state.chapters[1]).toMatchObject({
        ...{ hand: second.hand, way: 'drop', from: drop.from + drop.beats },
      });
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('Drop, tapped after a layer was taken out', () => {
  it.each(['band', 'riff', 'hats'] as const)('leaves the %s out until all comes back', (layer) => {
    const random = seededRandom(6);
    let count = 0;
    for (const { evening, beat } of moments(night(50000), 150, random)) {
      if (!isIn(evening.state, layer, beat)) continue;
      evening.tap({ type: 'layer', layer });
      evening.goOn(3);
      const moment = momentOf(evening);
      if (phraseAt(evening.state, moment.beat).kind === 'break') continue;
      const heard = heardAfter({ ...moment, evening }, { type: 'drop' }, 40);
      const drop = phrasesOf(evening.state).find(
        ({ kind, from }) => kind === 'break' && from >= moment.bar,
      )!;
      const back = drop.from + drop.beats;
      for (let at = drop.from; at < back; at++)
        expect(soundsAt(heard, at)[layer], `beat ${at} of ${drop.from}`).toBeUndefined();
      if (layer !== 'riff') expect(soundsAt(heard, back)[layer]).toBeDefined();
      count++;
    }
    expect(count).toBeGreaterThan(layer === 'riff' ? 5 : 40);
  });
});

describe('Drop, tapped between two tempos', () => {
  it('leaves everything as it is while the next variation is not decoded', () => {
    let count = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const evening = new SlowEvening({ ...night(seed), locked: ['rock', 'house', 'dembow'] });
      evening.start();
      while (evening.nowS < 1500) {
        const { state } = evening;
        const { beat, bar } = momentOf(evening);
        const hinge = phraseAt(state, beat);
        // On its first beat it is a line like any other.
        if (hinge.kind !== 'hinge' || bar === hinge.from) {
          evening.goOn(1, 1);
          continue;
        }
        const heard = new Set(soundsOf(pack, chapterAt(state, beat).hand));
        evening.missing = new Set([...pack.loops.keys()].filter((id) => !heard.has(id)));
        expect(evening.tap({ type: 'drop' })).toBeNull();
        expect(evening.state.lines).toEqual(state.lines);
        evening.missing = new Set();
        count++;
        evening.goOn(10);
      }
    }
    expect(count).toBeGreaterThan(20);
  });
});
