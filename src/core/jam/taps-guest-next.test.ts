// Taps on Guest around the line on which the next variation comes: tapped twice, while two are mixed, and before another
// tempo. Judged by the scores alone, so by what a listener would hear. At any moment and by genre: `taps-guest.test.ts`.
import { describe, expect, it } from 'vitest';
import { chapterAt, lineAt, phrasesOf } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import { goUpTo, momentOf } from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { isGuest, nextVariation, type JamState } from './jam.ts';
import type { Beat } from './score.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });

/**
 * Every three seconds of the first 25 minutes of 60 evenings at which the next variation is 4 bars away at most. The
 * evenings are played once for the tests that tap there, and each test taps on copies.
 */
function beforeTheNext() {
  nearTheNext ??= Array.from({ length: 60 }, (_, i) => i + 1).flatMap((seed) => {
    const evening = new FakeEvening(night(seed));
    evening.start();
    const found = [];
    while (evening.nowS < 1500) {
      evening.goOn(3);
      const { beat } = momentOf(evening);
      const { from } = nextVariation(evening.state, beat);
      if (from - beat <= 16)
        found.push({ seed, beat, from, nowS: evening.nowS, evening: evening.fork() });
    }
    return found;
  });
  return nearTheNext.map((each) => ({ ...each, evening: each.evening.fork() }));
}
let nearTheNext:
  | readonly {
      readonly seed: number;
      readonly beat: Beat;
      readonly from: Beat;
      readonly nowS: number;
      readonly evening: FakeEvening;
    }[]
  | undefined;

describe('Guest, tapped twice', () => {
  it('sends away the one that was called, also when it comes only with the next variation', () => {
    const others: string[] = [];
    let count = 0;
    for (const { seed, beat, evening: twice } of beforeTheNext()) {
      const calledIn = ({ asked, holds }: JamState) =>
        asked.flatMap(({ tap, layer }) =>
          tap.type === 'guest' ? (holds.find((h) => h.layer === layer && h.sound) ?? []) : [],
        );
      twice.tap({ type: 'guest' });
      const [first] = calledIn(twice.state);
      if (!first) continue;
      count++;
      twice.tap({ type: 'guest' });
      const [second] = calledIn(twice.state);
      if (second) others.push(`${seed}, beat ${beat}: ${first.sound}, then ${second.sound}`);
    }
    expect(count).toBeGreaterThan(300);
    expect(others).toEqual([]);
  });
});

describe('Guest, tapped while two variations are mixed', () => {
  it('leaves the voice or the riff of the one before alone, and brings another one', () => {
    const count = { voice: 0, riff: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      const evening = new FakeEvening(night(seed));
      evening.start();
      while (evening.nowS < 1200) {
        evening.goOn(4);
        const { beat } = momentOf(evening);
        const { chapters, lines } = evening.state;
        const { turn, number } = chapterAt(evening.state, beat);
        if (number === 0 || beat < turn[0] || beat >= turn[1]) continue;
        const { hand } = chapters[number - 1]!;
        const { stack } = lineAt({ lines }, beat);
        const layer = (['voice', 'riff'] as const).find((each) =>
          hand[each].includes(stack[each]!),
        );
        if (!layer) continue;
        const other = evening.fork();
        other.tap({ type: 'guest' });
        expect(isGuest(evening.state, stack[layer]!, beat)).toBe(false);
        const { holds } = other.state;
        expect(holds.filter(({ sound }) => sound === null)).toEqual([]);
        count[layer]++;
      }
    }
    expect(Math.min(count.voice, count.riff)).toBeGreaterThan(3);
  });
});

describe('Guest, tapped in the bars before the next variation', () => {
  it('is of another song than the variation in which it comes in', () => {
    let count = 0;
    // In the first 15 minutes, and a little closer to the line.
    for (const { beat, from, nowS, evening: other } of beforeTheNext()) {
      if (nowS > 900 || from - beat > 14) continue;
      other.tap({ type: 'guest' });
      const asked = other.state.asked.find(({ tap }) => tap.type === 'guest');
      if (!asked || asked.from < from) continue;
      const { sound } = other.state.holds.find(({ layer }) => layer === asked.layer)!;
      expect(isGuest(other.state, sound!, asked.from)).toBe(true);
      count++;
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('Guest, tapped one bar before the tempo changes', () => {
  it('comes after the echo of the old key', () => {
    let [count, answered] = [0, 0];
    for (let seed = 1; seed <= 30; seed++) {
      const evening = new FakeEvening(night(seed));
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
        other.tap({ type: 'guest' });
        count++;
        const from = other.state.asked.find(({ tap }) => tap.type === 'guest')?.from;
        if (from === undefined) continue;
        answered++;
        const echo = hinge.ending === 'throw' ? 8 : 0;
        const isAfterIt = from >= hinge.from + hinge.beats + echo;
        expect(from === bar || isAfterIt, `${bar}: ${from}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(40);
    expect(answered).toBeGreaterThan(0.8 * count);
  });
});
