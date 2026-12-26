// How one variation goes into the next: rarely with a hard cut, and between two tempos over a hinge.
import { describe, expect, it } from 'vitest';
import { chapterAt, endOf, phraseAt, phrasesOf } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import { goUpTo, momentOf, SlowEvening } from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { fitsOver, soundsOf } from './hand.ts';
import { nextVariation } from './jam.ts';
import { ROOMS, STYLES, type RoomId, type StyleId } from './loops.ts';

const pack = fakePack();
const played = (seed: number, locked: readonly StyleId[], seconds: number) => {
  const evening = new FakeEvening({ pack, seed, nights: [], locked });
  evening.start();
  return evening.goOn(seconds, 10);
};

describe('hard cuts', () => {
  it.each(STYLES)('come three times an hour at most, and far apart, in %s', (style) => {
    for (const seed of [1, 2, 3]) {
      const { state } = played(seed, [style], 3600);
      const { beat } = momentOf(Object.assign(played(seed, [style], 0), { state, nowS: 3600 }));
      const ways = state.chapters.filter(({ from }) => from <= beat);
      const cuts = ways.filter(({ way }) => way === 'cut').map(({ from }) => from);
      expect(cuts.length).toBeLessThanOrEqual(3);
      const bars = cuts.slice(1).map((from, i) => (from - cuts[i]!) / 4);
      expect(Math.min(...bars, Infinity)).toBeGreaterThanOrEqual(400);
      // What comes instead are not only carries.
      const others = ways.filter(({ way }) => way === 'drop' || way === 'guest').length;
      expect(others).toBeGreaterThan(ways.length / 5);
      // Two carries in a row only while the last cut is not long ago, and a break is still possible after one.
      for (const [i, { way, from }] of ways.entries()) {
        if (i === 0 || way !== 'carry' || ways[i - 1]!.way !== 'carry') continue;
        expect(cuts.some((cut) => cut < from && from - cut < 3200)).toBe(true);
      }
    }
  });
});

describe('a change of tempo', () => {
  /** Every hinge of some evenings, with the tempo before and after it and what comes right behind it. */
  const hinges = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => {
    const { state } = played(seed, ['rock', 'house', 'tropical', 'dembow'], 2700);
    return state.chapters.slice(1).flatMap(({ way, room: to, phrases }, i) => {
      const { room: from, phrases: before } = state.chapters[i]!;
      if (way !== 'hinge') return [];
      return [{ from, to, hinge: before.at(-1)!, first: phrases[0]! }];
    });
  });
  const isShared = ({ from, to }: { from: RoomId; to: RoomId }) =>
    ROOMS[from].echoS === ROOMS[to].echoS;

  it('is a hinge, also inside one genre, and nothing else is one', () => {
    for (const styles of [['metal'], ['metal', 'rave', 'dubstep']] as const) {
      const { chapters } = played(3, styles, 2700).state;
      const isMove = chapters.slice(1).map(({ room }, i) => room !== chapters[i]!.room);
      expect(chapters.slice(1).map(({ way }) => way === 'hinge')).toEqual(isMove);
      expect(isMove.filter(Boolean).length).toBeGreaterThan(2);
    }
  });

  it('ends with a throw only where the echo of the new tempo is as long as the old one', () => {
    const [shared, others] = [hinges.filter(isShared), hinges.filter((each) => !isShared(each))];
    expect(Math.min(shared.length, others.length)).toBeGreaterThan(8);
    expect(new Set(shared.map(({ hinge }) => hinge.ending))).toContain('throw');
    expect(new Set(others.map(({ hinge }) => hinge.ending))).toEqual(new Set(['none']));
  });

  it('lets a bass that is tapped in its first beat come at the next bar, and after an echo if there is one', () => {
    const waits: Record<string, Set<number>> = {};
    for (let seed = 1; seed <= 10; seed++) {
      const locked: readonly StyleId[] = seed % 2 ? ['rock', 'house'] : ['house', 'dembow'];
      const evening = new FakeEvening({ pack, seed, nights: [], locked });
      evening.start();
      while (evening.nowS < 1500) {
        const { beat } = momentOf(evening);
        const hinge = phrasesOf(evening.state).find(
          ({ kind, from }) => kind === 'hinge' && from > beat,
        );
        if (!hinge || endOf(hinge) >= evening.state.writtenTo) {
          evening.goOn(5, 1);
          continue;
        }
        const line = endOf(hinge);
        goUpTo(evening, line + 1);
        evening.tap({ type: 'layer', layer: 'bass' });
        const bass = evening.state.lines.find(({ from, stack }) => from >= line && stack.bass);
        (waits[hinge.ending] ??= new Set()).add(bass!.from - line);
      }
    }
    expect(waits).toEqual({ throw: new Set([8]), none: new Set([4]) });
  });

  it('is taken back when what it leads to is late, and comes once it is there', () => {
    let count = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const evening = new SlowEvening({ pack, seed, nights: [], locked: ['rock', 'house'] });
      evening.start();
      const isHinge = ({ kind }: { kind: string }) => kind === 'hinge';
      while (!phrasesOf(evening.state).some(isHinge)) evening.goOn(2, 1);
      const { from } = phrasesOf(evening.state).find(isHinge)!;
      if (momentOf(evening).beat > from - 9) continue;
      goUpTo(evening, from - 9);
      const { hand } = nextVariation(evening.state, from - 9);
      const heard = new Set(soundsOf(pack, chapterAt(evening.state, from - 9).hand));
      // The new bed needs longer than the hinge would have lasted.
      evening.missing = new Set([...pack.loops.keys()].filter((id) => !heard.has(id)));
      evening.tap({ type: 'swap', part: 'bed' });
      const { beds } = evening.state.next.hand;
      if (beds.join() === hand.beds.join()) continue;
      evening.goOn(12, 0.5);
      expect(phraseAt(evening.state, from).kind).not.toBe('hinge');
      evening.missing = new Set();
      evening.goOn(60, 1);
      count++;
      const written = phrasesOf(evening.state);
      const lost = written.filter(isHinge).filter((hinge) => {
        const end = endOf(hinge);
        if (end >= evening.state.writtenTo) return false;
        const [old, now] = [chapterAt(evening.state, hinge.from), chapterAt(evening.state, end)];
        return old.room === now.room;
      });
      expect(lost).toEqual([]);
      expect(evening.state.chapters.at(-1)!.hand.beds.join()).toBe(beds.join());
    }
    expect(count).toBeGreaterThan(8);
  });
});

describe('the phrase at a beat', () => {
  const { state } = played(5, ['rock', 'house'], 3600);
  const all = phrasesOf(state);

  it('is the last one that has begun, in every chapter', () => {
    for (let beat = 0; beat < state.writtenTo; beat += 3)
      expect(phraseAt(state, beat)).toBe(all.findLast(({ from }) => from <= beat) ?? all[0]);
    expect(phraseAt(state, -4)).toBe(all[0]);
  });

  it('is found without a look into what is long over', () => {
    let looks = 0;
    const chapters = state.chapters.map((chapter) => ({
      ...chapter,
      get phrases() {
        looks++;
        return chapter.phrases;
      },
    }));
    expect(chapters.length).toBeGreaterThan(25);
    phraseAt({ ...state, chapters }, state.writtenTo - 1);
    expect(looks).toBeLessThan(6);
  });
});

describe('the voice over a bed', () => {
  const nights = STYLES.flatMap((style) => [1, 2, 3].map((seed) => played(seed, [style], 1800)));
  const phrasesOfAll = nights.flatMap(({ state }) =>
    state.chapters.slice(0, -1).flatMap(({ hand, way, phrases }) =>
      phrases.map((phrase, i) => ({
        ...{ state, hand, way, i, phrase },
        before: state.lines.findLast(({ from }) => from < phrase.from),
        lines: state.lines.filter(({ from }) => from >= phrase.from && from < endOf(phrase)),
      })),
    ),
  );

  it('is the one that was sung over these very bars, if there is one in the hand', () => {
    let count = 0;
    for (const { hand, way, i, lines } of phrasesOfAll) {
      // In a turn the voice of one variation sounds over the band of the other, and a guest goes on after it.
      if (i === 0 || (i === 1 && way === 'guest')) continue;
      for (const { bed, stack } of lines) {
        const own = hand.voice.filter((id) => pack.loops.get(id)!.bed === bed);
        if (!own.length || !stack.voice) continue;
        expect(own).toContain(stack.voice);
        count++;
      }
    }
    expect(count).toBeGreaterThan(100);
  });

  it('goes on as a guest when the new band comes, also where that has a voice of its own', () => {
    const next = phrasesOfAll.filter(({ i, way }) => i === 1 && way === 'guest');
    const cases = next.flatMap(({ hand, before, lines }) => {
      const guest = before?.stack.voice;
      const { bed, stack } = lines[0]!;
      const own = hand.voice.filter((id) => pack.loops.get(id)!.bed === bed);
      if (!guest || !hand.voice.includes(guest) || !fitsOver(pack, guest, bed)) return [];
      return own.length && !own.includes(guest) ? [stack.voice === guest] : [];
    });
    expect(cases.length).toBeGreaterThan(3);
    expect(cases.filter(Boolean).length / cases.length).toBeGreaterThan(0.6);
  });
});
