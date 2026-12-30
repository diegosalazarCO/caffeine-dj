// What the listener wants to come next: which genres, which variation, which song for a part, and when. None of it may be
// heard as a jump, whenever it is tapped.
// Which variation and which song the card shows is in `wishes-card.test.ts`.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import { chapterAt, endOf, phraseAt, phrasesOf } from './course.ts';
import { anyWish, FakeEvening } from './fake-evening.ts';
import {
  firstBeat,
  goUpTo,
  heardAfter,
  lineOf,
  momentOf,
  moments,
  playedFor,
  playing,
  shownIn,
  SlowEvening,
  soundsAt,
} from './fake-moments.ts';
import { fakePack } from './fake-pack.ts';
import { openingOf, soundsOf } from './hand.ts';
import {
  againOf,
  canBrowse,
  canHurry,
  canSwap,
  MOST_ROUNDS,
  newJam,
  nextVariation,
  type Chapter,
  type JamState,
  type Moment,
  type Tap,
} from './jam.ts';
import { PARTS, STYLES, type StyleId } from './loops.ts';
import { heardIn, misfits } from './measures.ts';
import type { Beat } from './score.ts';

const pack = fakePack();
const night = (seed: number, locked: readonly StyleId[] = []) => ({
  ...{ pack, seed, nights: [] },
  locked,
});
const begun = (seed: number, locked: readonly StyleId[] = [], seconds = 20) =>
  playedFor(night(seed, locked), seconds);
const seeds = (count: number) => Array.from({ length: count }, (_, i) => 1 + i);

describe('before the start', () => {
  it('opens with one of the genres that are locked in', () => {
    for (const seed of seeds(30)) {
      expect(['house', 'dembow']).toContain(newJam(night(seed, ['dembow', 'house'])).next.style);
    }
  });

  it('deals another opening only when its genre is locked out', () => {
    const evening = new FakeEvening(night(1));
    const { next } = evening.state;
    expect(evening.tap({ type: 'lock', styles: [next.style, 'dembow'] })).toBeNull();
    expect(evening.state.next).toEqual(next);
    const other = STYLES.find((style) => style !== next.style)!;
    evening.tap({ type: 'lock', styles: [other] });
    expect(evening.state).toMatchObject({ locked: [other], next: { style: other, from: 0 } });
    evening.tap({ type: 'lock', styles: [] });
    expect(evening.state).toMatchObject({ locked: [], next: { style: other } });
  });

  it('begins with what was chosen and swapped', () => {
    const evening = new FakeEvening(night(2));
    evening.tap({ type: 'browse', step: 1 });
    evening.tap({ type: 'swap', part: 'drums' });
    const { hand, style } = evening.state.next;
    evening.start();
    expect(evening.state.chapters[0]).toMatchObject({ style, hand, way: 'open', tapped: true });
  });

  it('does nothing on a tap that is about what plays', () => {
    const { state } = new FakeEvening(night(3));
    const taps: readonly Tap[] = [
      { type: 'next' },
      { type: 'again' },
      { type: 'drop' },
      { type: 'guest' },
      { type: 'layer', layer: 'kick' },
    ];
    for (const tap of taps) {
      const evening = new FakeEvening(night(3));
      expect(evening.tap(tap)).toBeNull();
      expect({ ...evening.state, taps: 0 }).toEqual(state);
    }
  });
});

describe('1,000 wishes at any moment', () => {
  const random = seededRandom(11);
  const tries = moments(night(200), 1000, random).map((moment) => {
    const { evening, beat } = moment;
    const tap = anyWish(evening.state, random);
    const [before, heard] = [evening.state, heardIn(evening.scores)];
    const after = heardAfter(moment, tap, 0);
    return { tap, beat, now: moment.now, before, after: evening.state, heard, later: after };
  });

  it('let the phrase that plays go on to its end, but for its last bar at most', () => {
    let count = 0;
    for (const { beat, before, heard, later } of tries) {
      const isOther = (at: Beat) => !isSame(soundsAt(later, at), soundsAt(heard, at));
      const from = firstBeat(Math.max(0, beat - 40), isOther);
      // A layer that was tapped before and is still on its way can find another way in.
      if (from === Infinity || before.asked.length) continue;
      count++;
      expect(from).toBeGreaterThanOrEqual(beat);
      const end = endOf(phraseAt(before, beat));
      expect(from).toBeGreaterThanOrEqual(end - 4);
    }
    expect(count).toBeGreaterThan(200);
  });

  it('leave the tempo as it was up to there', () => {
    for (const { beat, heard, later } of tries)
      for (const each of heard.tempo)
        if (each.beat <= beat) expect(later.tempo).toContainEqual(each);
  });

  it('let every variation begin at the end of a phrase or of a hinge', () => {
    for (const { after } of tries)
      for (const [i, { from }] of after.chapters.entries())
        if (i > 0) expect(endOf(after.chapters[i - 1]!.phrases.at(-1)!)).toBe(from);
  });

  it('show only what may be played', () => {
    for (const { after, beat } of tries) {
      const { style } = nextVariation(after, beat);
      if (after.locked.length) expect(after.locked).toContain(style);
    }
  });

  it('can do something exactly where the screen says so', () => {
    const kinds = { yes: 0, no: 0 };
    for (const { tap, before, after, beat, now } of tries) {
      if (tap.type !== 'browse' && tap.type !== 'swap') continue;
      const loops = { ready: new Set(pack.loops.keys()), atHand: new Set(pack.loops.keys()) };
      const moment = { now, beat, bar: 4 * Math.ceil(beat / 4) };
      const can =
        tap.type === 'browse'
          ? canBrowse(before, tap.step, loops, moment)
          : canSwap(before, tap.part, loops, moment);
      const [old, shown] = [before, after].map((state) => nextVariation(state, beat).hand);
      expect(!isSame(old, shown)).toBe(can);
      kinds[can ? 'yes' : 'no']++;
    }
    expect(Math.min(kinds.yes, kinds.no)).toBeGreaterThan(50);
  });

  // The DJ remembers what it answered about a state, as the card asks with every tick.
  it('say the same however often the card asks, also with other loops at hand and at a later beat', () => {
    const offers = (state: JamState, atHand: ReadonlySet<string>, moment: Moment) => [
      ...PARTS.map((part) => canSwap(state, part, { ready: atHand, atHand }, moment)),
      ...([1, -1] as const).map((step) =>
        canBrowse(state, step, { ready: atHand, atHand }, moment),
      ),
    ];
    const everything = new Set(pack.loops.keys());
    const other = { loops: 0, beat: 0 };
    for (const { before, beat, now } of tries.slice(0, 400)) {
      // Nothing but the variations that are known, so there is none to go on to.
      const hands = [...before.chapters, before.next].map(({ hand }) => hand);
      const little = new Set(hands.flatMap((hand) => soundsOf(pack, hand)));
      const moment = { now, beat, bar: 4 * Math.ceil(beat / 4) };
      // By then the variation that is written already has begun, and the one after it is shown.
      const then = nextVariation(before, beat).from + 64;
      const later = { now: then, beat: then, bar: then };
      const asked = [
        [everything, moment],
        [little, moment],
        [everything, later],
        [everything, moment],
        [little, moment],
      ] as const;
      const answers = asked.map(([atHand, at]) => offers(before, atHand, at));
      // A copy is a state that nobody has asked about.
      const first = asked.map(([atHand, at]) => offers({ ...before }, atHand, at));
      expect(answers).toEqual(first);
      if (!isSame(answers[0], answers[1])) other.loops++;
      if (!isSame(answers[0], answers[2])) other.beat++;
    }
    expect(other.loops).toBeGreaterThan(200);
    expect(other.beat).toBeGreaterThan(20);
  });
});

describe('genres that are locked in', () => {
  it('change nothing else while the next variation is one of them', () => {
    for (const seed of seeds(10)) {
      const evening = begun(seed);
      const styles = [evening.state.chapters[0]!.style, shownIn(evening).style, 'cumbia'] as const;
      evening.happens({ type: 'tick' });
      const before = evening.state;
      expect(evening.tap({ type: 'lock', styles })).toBeNull();
      const { locked, taps: _, ...after } = evening.state;
      expect(locked).toEqual(STYLES.filter((style) => styles.includes(style)));
      expect(after).toMatchObject({ chapters: before.chapters, next: before.next });
    }
  });

  it('end the one that plays with the phrase after the current one, and never later', () => {
    let count = 0;
    for (const moment of moments(night(600), 300, seededRandom(13))) {
      const { evening, beat } = moment;
      const plays = chapterAt(evening.state, beat);
      const style = STYLES[(1 + STYLES.indexOf(plays.style)) % STYLES.length]!;
      const end = endOf(phraseAt(evening.state, beat));
      // Rounds of Loop come first.
      if (evening.state.chapters.at(-1) !== plays || againOf(evening.state, moment).rounds)
        continue;
      evening.tap({ type: 'lock', styles: [style] });
      const { chapters, next } = evening.state;
      const came = [...chapters, next].find((each) => each.from > beat)!;
      expect(came.style).toBe(style);
      const isOtherRoom = plays.room !== came.room;
      expect(came.from - (isOtherRoom ? 8 : 0)).toBeLessThanOrEqual(Math.max(end + 32, beat + 40));
      evening.goOn(60);
      expect(chapterAt(evening.state, momentOf(evening).beat).style).toBe(style);
      count++;
    }
    expect(count).toBeGreaterThan(80);
  });

  it('are the only ones that are heard from then on', () => {
    for (const styles of [['house'], ['dembow', 'cumbia'], ['rock', 'metal', 'house']] as const) {
      const evening = begun(8, [], 60);
      evening.tap({ type: 'lock', styles });
      const from = evening.state.chapters.findIndex(({ style }) =>
        (styles as readonly string[]).includes(style),
      );
      evening.goOn(1500);
      const route = evening.state.chapters.slice(Math.max(1, from)).map(({ style }) => style);
      expect(new Set(route)).toEqual(new Set(styles));
    }
  });
});

describe('genres that are locked in while nothing of them is at hand', () => {
  class Away extends SlowEvening {
    override get atHand() {
      return this.ready;
    }
  }
  const HOUSE = new Set(
    [...pack.loops.values()].flatMap(({ style, id }) => (style === 'house' ? [id] : [])),
  );
  /** The Mac goes away, and only House is locked in. */
  function lockedAway(seed: number, seconds: number) {
    const evening = new Away(night(seed, ['metal', 'rock']));
    if (seconds) {
      evening.start();
      evening.goOn(seconds);
    }
    evening.missing = HOUSE;
    evening.tap({ type: 'lock', styles: ['house'] });
    expect(evening.state.locked).toEqual(['house']);
    expect(shownIn(evening).style).not.toBe('house');
    return evening;
  }

  it('open the evening when the Mac is back in time', () => {
    const evening = lockedAway(3, 0);
    evening.missing = new Set();
    evening.start();
    expect(evening.state.chapters[0]).toMatchObject({ style: 'house', way: 'open' });
  });

  it('come with the phrase after the current one, counted from when the Mac is back', () => {
    for (const seed of seeds(8))
      // A song fades out, and what is held has to do, or the evening goes on for a while already.
      for (const seconds of [0, 5, 30, 100]) {
        const evening = lockedAway(seed, seconds);
        if (!seconds) evening.start();
        evening.goOn(10);
        expect(evening.state.chapters.every(({ style }) => style !== 'house')).toBe(true);
        evening.missing = new Set();
        const { beat } = momentOf(evening);
        const end = endOf(phraseAt(evening.state, beat));
        evening.goOn(0.1, 0.1);
        const { chapters, next } = evening.state;
        const coming = [...chapters, next].filter(({ from }) => from > beat);
        for (const { style } of coming) expect(style).toBe('house');
        expect(coming[0]!.from - 8).toBeLessThanOrEqual(Math.max(end + 32, beat + 40));
      }
  });

  it('come after the rounds of Loop that were asked for in the meantime', () => {
    for (const seed of seeds(8)) {
      const evening = lockedAway(seed, 30);
      evening.tap({ type: 'again' });
      evening.tap({ type: 'again' });
      const { from } = shownIn(evening);
      evening.missing = new Set();
      evening.goOn(0.1, 0.1);
      expect(againOf(evening.state, momentOf(evening)).rounds).toBe(2);
      expect(shownIn(evening).style).toBe('house');
      expect(Math.abs(shownIn(evening).from - from)).toBeLessThanOrEqual(8);
    }
  });
});

describe('Mix Next', () => {
  it('brings another tempo 16 beats after the tap at the earliest, like every other wish', () => {
    // A roll that has begun lasts up to the first bar line after 16 beats.
    let count = 0;
    const random = seededRandom(17);
    for (const { evening, beat } of moments(night(1100), 400, random)) {
      const { length } = evening.state.tempo;
      const known = evening.state.tempo.at(-1)!.beat;
      if (known > beat) continue;
      const styles = [STYLES[Math.floor(STYLES.length * random())]!];
      for (const tap of [{ type: 'lock', styles }, { type: 'next' }] as const) evening.tap(tap);
      evening.goOn(20);
      const change = evening.state.tempo[length];
      if (!change) continue;
      expect(change.beat).toBeGreaterThanOrEqual(beat + 16);
      count++;
    }
    expect(count).toBeGreaterThan(50);
  });

  it('can be tapped exactly where the variation then comes sooner', () => {
    const kinds = { yes: 0, no: 0 };
    for (const moment of moments(night(800), 300, seededRandom(16))) {
      const { evening, beat } = moment;
      const { state } = evening;
      const can = canHurry(state, moment);
      const { hand, from } = nextVariation(state, beat);
      evening.tap({ type: 'next' });
      const { chapters, next } = evening.state;
      const came = [...chapters, next].find((each) => each.from > beat && isSame(each.hand, hand))!;
      if (can) expect(came.from).toBeLessThan(from);
      else expect(came.from).toBe(from);
      kinds[can ? 'yes' : 'no']++;
      // Once is enough. In a break it is on its way by then, and what follows it can be asked for.
      const isShown = isSame(nextVariation(evening.state, beat).hand, hand);
      if (isShown) expect(canHurry(evening.state, moment)).toBe(false);
    }
    expect(Math.min(kinds.yes, kinds.no)).toBeGreaterThan(30);
    const { state } = new FakeEvening(night(1));
    expect(canHurry(state, { now: 0, beat: 0, bar: 0 })).toBe(false);
  });

  it('comes at the next line between two phrases that is two bars away', () => {
    let count = 0;
    for (const moment of moments(night(800), 300, seededRandom(14))) {
      const { evening, beat, now } = moment;
      const { state } = evening;
      const next = nextVariation(state, beat);
      const plays = state.chapters.findLast(({ from }) => from < next.from)!;
      if (next !== nextVariation(state, now) || plays.turn[1] + 32 > beat + 8) continue;
      const planned = lineOf(state, beat);
      const ends = phrasesOf(state).map(endOf);
      const soonest = ends.find((end) => end >= beat + 8)!;
      evening.tap({ type: 'next' });
      // In a break it is on its way at once.
      const { chapters, next: last } = evening.state;
      const came = [...chapters, last].find(
        (each) => each.from > beat && isSame(each.hand, next.hand),
      )!;
      const isOtherRoom = plays.room !== next.room;
      expect(came.from - (isOtherRoom ? 8 : 0)).toBe(Math.min(planned, soonest));
      count++;
    }
    expect(count).toBeGreaterThan(100);
  });

  it('lets a variation that has just begun play its own bed first', () => {
    const evening = begun(9, [], 1);
    evening.tap({ type: 'next' });
    expect(lineOf(evening.state, 0)).toBe(32);
    goUpTo(evening, 40);
    evening.tap({ type: 'next' });
    const [, second] = evening.state.chapters;
    expect(lineOf(evening.state, 40)).toBeGreaterThanOrEqual(second!.turn[1] + 32);
  });
});

describe('Loop', () => {
  const ROUND = 128;
  const roundsIn = (evening: FakeEvening) => againOf(evening.state, momentOf(evening)).rounds;
  const again = (evening: FakeEvening, times = 1) => {
    for (let i = 0; i < times; i++) evening.tap({ type: 'again' });
  };

  it('lets what plays go on for one more round with each tap, and the same variation comes after it', () => {
    let count = 0;
    for (const moment of moments(night(1300), 200, seededRandom(21))) {
      const { evening, beat } = moment;
      const { state } = evening;
      if (!againOf(state, moment).canTap || state.again) continue;
      const next = nextVariation(state, beat);
      const plays = state.chapters.findLast(({ from }) => from < next.from)!;
      again(evening, 2);
      const later = nextVariation(evening.state, beat);
      expect(later.from).toBe(next.from + 2 * ROUND);
      expect(later.hand).toEqual(next.hand);
      expect(roundsIn(evening)).toBe(2);
      // Past the old line it is still the same one, in its own tempo.
      goUpTo(evening, next.from + ROUND);
      expect(chapterAt(evening.state, next.from + ROUND).number).toBe(plays.number);
      goUpTo(evening, later.from + 8);
      expect(chapterAt(evening.state, later.from + 8)).toMatchObject({
        ...{ number: plays.number + 1, from: later.from, hand: next.hand },
      });
      count++;
    }
    expect(count).toBeGreaterThan(100);
  });

  it('leaves no hole where the next variation was to come, also when it is tapped in the last bars', () => {
    let count = 0;
    for (const seed of seeds(60)) {
      const evening = begun(seed);
      const { from } = shownIn(evening);
      // By then all of it is written already, with the way into the next one.
      goUpTo(evening, from - 1 - (seed % 24));
      if (!againOf(evening.state, momentOf(evening)).canTap) continue;
      const { beat } = momentOf(evening);
      again(evening);
      if (nextVariation(evening.state, beat).from !== from + ROUND) continue;
      goUpTo(evening, from + 60);
      const heard = heardIn(evening.scores);
      const silentFor = (at: Beat): number =>
        Object.keys(soundsAt(heard, at)).length ? 0 : 1 + silentFor(at + 1);
      for (let at = beat; at < from + 32; at++) expect(silentFor(at)).toBeLessThanOrEqual(2);
      for (const chapter of evening.state.chapters) expect(misfits(pack, chapter)).toEqual([]);
      count++;
    }
    expect(count).toBeGreaterThan(20);
  });

  it('counts the rounds down, and forgets them with the variation', () => {
    const evening = begun(5);
    const { from } = shownIn(evening);
    again(evening, 2);
    const counted = [from + 1, from + ROUND + 1, from + 2 * ROUND + 9].map((beat) => {
      goUpTo(evening, beat);
      return roundsIn(evening);
    });
    expect(counted).toEqual([2, 1, 0]);
  });

  it('lets go after the most rounds, and the next one comes as it was planned', () => {
    for (const seed of seeds(20)) {
      const evening = begun(seed);
      const { from, hand } = shownIn(evening);
      again(evening, MOST_ROUNDS);
      expect(roundsIn(evening)).toBe(MOST_ROUNDS);
      again(evening);
      expect(roundsIn(evening)).toBe(0);
      expect(shownIn(evening)).toMatchObject({ from, hand });
    }
  });

  it('ends with Mix Next, and goes on when the next one is another one', () => {
    for (const seed of seeds(20)) {
      const evening = begun(seed);
      const lineIn = () => lineOf(evening.state, momentOf(evening).beat);
      const line = lineIn();
      again(evening, 2);
      evening.tap({ type: 'browse', step: 1 });
      evening.tap({ type: 'swap', part: 'drums' });
      expect(roundsIn(evening)).toBe(2);
      expect(lineIn()).toBe(line + 2 * ROUND);
      evening.tap({ type: 'next' });
      expect(roundsIn(evening)).toBe(0);
      expect(lineIn()).toBeLessThanOrEqual(line);
    }
  });

  it('keeps its rounds when another genre is locked in, which then comes after them', () => {
    for (const seed of seeds(20)) {
      const evening = begun(seed);
      const plays = playing(evening).style;
      const style = STYLES[(1 + STYLES.indexOf(plays)) % STYLES.length]!;
      again(evening, 2);
      const { from } = shownIn(evening);
      evening.tap({ type: 'lock', styles: [style] });
      expect(roundsIn(evening)).toBe(2);
      expect(shownIn(evening).style).toBe(style);
      // A change of tempo takes two bars of its own.
      expect(Math.abs(shownIn(evening).from - from)).toBeLessThanOrEqual(8);
      evening.tap({ type: 'next' });
      expect(roundsIn(evening)).toBe(0);
      expect(shownIn(evening).from).toBeLessThan(from - ROUND);
    }
  });

  it('takes away the stop that was meant for a cut', () => {
    let count = 0;
    for (const seed of seeds(300)) {
      const evening = begun(seed);
      const { from } = shownIn(evening);
      goUpTo(evening, from - 24);
      const { beat } = momentOf(evening);
      const last = phraseAt(evening.state, from - 1);
      if (shownIn(evening).way !== 'cut' || last.ending !== 'stop' || last.from >= from) continue;
      again(evening);
      if (nextVariation(evening.state, beat).from !== from + ROUND) continue;
      expect(phraseAt(evening.state, from - 1).ending).not.toBe('stop');
      count++;
    }
    expect(count).toBeGreaterThan(5);
  });

  it('cannot be tapped in the moment in which the next variation begins', () => {
    let count = 0;
    for (const seed of seeds(40)) {
      const evening = begun(seed);
      goUpTo(evening, shownIn(evening).from - 40);
      const second = evening.state.chapters[1];
      if (!second) continue;
      // By the time that the tap counts, it is no longer the next one.
      goUpTo(evening, second.turn[0]);
      const { now, beat } = momentOf(evening);
      expect(now).toBeLessThan(second.turn[0]);
      if (beat < second.turn[0]) continue;
      expect(againOf(evening.state, momentOf(evening)).canTap).toBe(false);
      const { from } = nextVariation(evening.state, beat);
      again(evening);
      expect(evening.state.again).toBeNull();
      expect(nextVariation(evening.state, beat).from).toBe(from);
      count++;
    }
    expect(count).toBeGreaterThan(20);
  });

  it('does nothing before the start', () => {
    const evening = new FakeEvening(night(4));
    const { next } = evening.state;
    again(evening);
    expect(evening.state).toMatchObject({ next, again: null });
    expect(againOf(evening.state, momentOf(evening))).toEqual({ rounds: 0, canTap: false });
  });
});

describe('a next variation whose loops are late', () => {
  function late(seed: number) {
    const evening = new SlowEvening(night(seed));
    evening.start();
    evening.goOn(20);
    evening.tap({ type: 'browse', step: 1 });
    const next = shownIn(evening);
    evening.missing = new Set(openingOf(pack, next.hand));
    return { evening, next, line: lineOf(evening.state, momentOf(evening).beat) };
  }

  it('lets the one that plays go on, and comes on a line between two phrases once they are there', () => {
    for (const seed of seeds(12)) {
      const { evening, next, line } = late(seed);
      goUpTo(evening, line + 40);
      const plays = chapterAt(evening.state, line + 40);
      expect(plays.number).toBe(0);
      const heard = heardIn(evening.scores);
      const isHole = (at: Beat) =>
        at < line + 40 &&
        phraseAt(evening.state, at).ending === 'none' &&
        !Object.keys(soundsAt(heard, at)).length;
      expect(firstBeat(0, isHole)).toBe(Infinity);

      evening.missing = new Set();
      const { beat } = momentOf(evening);
      evening.happens({ type: 'tick' });
      expect(shownIn(evening).hand).toEqual(next.hand);
      const soon = lineOf(evening.state, beat);
      expect((soon - line) % 32).toBe(0);
      expect(soon - beat).toBeGreaterThanOrEqual(8);
      expect(soon - beat).toBeLessThan(40);
      evening.goOn(45);
      expect(evening.state.chapters[1]).toMatchObject({ hand: next.hand, style: next.style });
    }
  });

  it('is replaced by one that is at hand when the Mac is gone', () => {
    class Away extends SlowEvening {
      override get atHand() {
        return this.ready;
      }
    }
    const evening = new Away(night(3));
    evening.start();
    evening.goOn(20);
    evening.missing = new Set(openingOf(pack, evening.state.next.hand));
    evening.goOn(120);
    const [, second] = evening.state.chapters;
    expect(openingOf(pack, second!.hand).every((id) => evening.ready.has(id))).toBe(true);
  });
});

describe('a tap on a layer while the next variation is written already', () => {
  it('leaves all that is known of the night as it is, and its files with it', () => {
    let count = 0;
    for (const { evening, beat } of moments(night(900), 300, seededRandom(15))) {
      const { state } = evening;
      const last = state.chapters.at(-1)!;
      if (last.from <= beat) continue;
      for (const layer of ['kick', 'band', 'voice'] as const) {
        const other = evening.fork();
        other.tap({ type: 'layer', layer });
        const { chapters, next } = other.state;
        const known = [...chapters, next, next.after, next.after?.after];
        const isKnown = ({ hand, from }: Pick<Chapter, 'hand' | 'from'>) =>
          known.some((each) => each && each.from === from && isSame(each.hand, hand));
        expect([last, state.next].every(isKnown)).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(100);
  });
});
