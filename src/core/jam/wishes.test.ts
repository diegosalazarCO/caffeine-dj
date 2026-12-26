// What the listener wants to come next: which genres, which variation, which song for a part, and when. None of it may be
// heard as a jump, whenever it is tapped.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import { chapterAt, endOf, phraseAt, phrasesOf } from './course.ts';
import { anyWish, FakeEvening } from './fake-evening.ts';
import {
  firstBeat,
  goUpTo,
  heardAfter,
  momentOf,
  moments,
  playing,
  SlowEvening,
  soundsAt,
} from './fake-moments.ts';
import { fakePack, fakePackFile } from './fake-pack.ts';
import { baseOf, basesOf, bedOf, fitsOver, openingOf, songOf, soundOf } from './hand.ts';
import {
  againOf,
  canBrowse,
  canHurry,
  canSwap,
  MOST_ROUNDS,
  newJam,
  nextVariation,
  type Chapter,
  type Hand,
  type JamState,
  type Tap,
  type Variation,
} from './jam.ts';
import { homesIn, isOneHome, parsePack, PARTS, STYLES, type Part, type StyleId } from './loops.ts';
import { heardIn, misfits } from './measures.ts';
import type { Beat } from './score.ts';

const pack = fakePack();
const night = (seed: number, locked: readonly StyleId[] = []) => ({
  ...{ pack, seed, nights: [] },
  locked,
});
const begun = (seed: number, locked: readonly StyleId[] = [], seconds = 20) => {
  const evening = new FakeEvening(night(seed, locked));
  evening.start();
  return evening.goOn(seconds);
};
const shownIn = (evening: FakeEvening) => nextVariation(evening.state, momentOf(evening).beat);
const songAt = (hand: Hand, part: Part) => {
  const sound = soundOf(pack, hand, part);
  return sound && songOf(pack, sound);
};
const canGoBack = (evening: FakeEvening) => {
  const all = new Set(pack.loops.keys());
  return canBrowse(evening.state, -1, { ready: all, atHand: all }, momentOf(evening));
};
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
});

/** The line on which the variation before this one ends. */
function lineOf(state: JamState, beat: Beat): Beat {
  const next = nextVariation(state, beat);
  const plays = state.chapters.findLast(({ from }) => from < next.from)!;
  return next.from - (plays.room === next.room ? 0 : 8);
}

describe('another variation', () => {
  const step = (evening: FakeEvening, by: 1 | -1) => evening.tap({ type: 'browse', step: by });

  it('is of the same genre and has another base song each time, until all of its tempo had their turn', () => {
    for (const seed of seeds(20)) {
      const evening = begun(seed);
      const { style } = shownIn(evening);
      const heard: Variation[] = [evening.state.chapters[0]!, shownIn(evening)];
      for (let i = 0; i < 9; i++) {
        step(evening, 1);
        expect(shownIn(evening)).toMatchObject({ style, tapped: true });
        heard.push(shownIn(evening));
      }
      const bases = heard.map(({ hand }) => baseOf(pack, hand));
      for (const [i, base] of bases.slice(1).entries()) expect(base).not.toBe(bases[i]);
      for (const home of homesIn(pack)) {
        const its = bases.filter((_, i) => isOneHome(heard[i]!, home));
        const round = its.slice(0, basesOf(pack, home).length);
        expect(new Set(round).size, `${seed}`).toBe(round.length);
      }
    }
  });

  it('comes in the other tempos of its genre too, until all of its songs were there', () => {
    const songs = homesIn(pack)
      .filter(({ style }) => style === 'metal')
      .flatMap((home) => basesOf(pack, home).map(({ songId }) => songId));
    for (const seed of seeds(10)) {
      const evening = begun(seed, ['metal']);
      const shown: Variation[] = [shownIn(evening)];
      for (let i = 0; i < 60; i++) {
        step(evening, 1);
        shown.push(shownIn(evening));
      }
      expect(new Set(shown.map(({ room }) => room))).toEqual(new Set(pack.rooms.get('metal')));
      const bases = [evening.state.chapters[0]!, ...shown].map(({ hand }) => baseOf(pack, hand));
      expect(new Set(bases)).toEqual(new Set(songs));
    }
  });

  it('is there again in its own tempo on the way back, and is played in it', () => {
    let count = 0;
    for (const seed of seeds(20)) {
      const evening = begun(seed, ['metal']);
      const first = shownIn(evening);
      for (let i = 0; i < 8 && shownIn(evening).room === first.room; i++) step(evening, 1);
      const moved = shownIn(evening);
      if (moved.room === first.room) continue;
      count++;
      while (shownIn(evening).at > 0) step(evening, -1);
      expect(shownIn(evening)).toMatchObject({ room: first.room, hand: first.hand });
      while (shownIn(evening).room !== moved.room) step(evening, 1);
      expect(shownIn(evening).hand).toEqual(moved.hand);
      evening.goOn(200, 5);
      expect(evening.state.chapters[1]).toMatchObject({ room: moved.room, hand: moved.hand });
      const isMove = moved.room !== evening.state.chapters[0]!.room;
      expect(evening.state.chapters[1]!.way === 'hinge').toBe(isMove);
    }
    expect(count).toBeGreaterThan(10);
  });

  it('can still be seen after the way back out of another tempo, also while a break plays', () => {
    const kinds = { inBreak: 0, other: 0 };
    for (const seed of seeds(12)) {
      const evening = begun(seed, ['metal']);
      for (let i = 0; i < 40; i++) {
        evening.goOn(11, 1);
        const other = evening.fork();
        const { room } = other.state.chapters.at(-1)!;
        for (let k = 0; k < 12 && shownIn(other).room === room; k++) step(other, 1);
        const moved = shownIn(other);
        other.tap({ type: 'next' });
        other.goOn(1, 0.5);
        if (moved.room === room || !isSame(shownIn(other).hand, moved.hand)) continue;
        const isBreak = phraseAt(other.state, momentOf(other).beat).kind === 'break';
        while (shownIn(other).room !== room && canGoBack(other)) {
          const { at } = shownIn(other);
          step(other, -1);
          // The card shows the one before, and not what is to follow it.
          expect(shownIn(other).at).toBe(at - 1);
        }
        kinds[isBreak ? 'inBreak' : 'other']++;
      }
    }
    expect(Math.min(kinds.inBreak, kinds.other)).toBeGreaterThan(10);
  });

  it('goes back to the ones before, and on again', () => {
    const evening = begun(4);
    const hands = [shownIn(evening).hand];
    for (let i = 0; i < 3; i++) {
      step(evening, 1);
      hands.push(shownIn(evening).hand);
    }
    for (const i of [2, 1, 0]) {
      step(evening, -1);
      expect(shownIn(evening).hand).toEqual(hands[i]);
    }
    // There is nothing before the first one.
    expect(step(evening, -1)).toBeNull();
    step(evening, 1);
    expect(shownIn(evening).hand).toEqual(hands[1]);
  });

  it('remembers the last forty', () => {
    const evening = begun(5);
    for (let i = 0; i < 50; i++) step(evening, 1);
    expect(shownIn(evening).seen).toHaveLength(40);
    expect(shownIn(evening).at).toBe(39);
  });

  it('comes on the same line and in the same way, or a phrase later when that is too close', () => {
    const counts = { same: 0, later: 0 };
    for (const moment of moments(night(400), 400, seededRandom(12))) {
      const { evening, beat, now } = moment;
      const before = evening.state;
      const old = nextVariation(before, beat);
      if (old !== nextVariation(before, now) || !before.chapters.includes(old as never)) continue;
      const line = lineOf(before, beat);
      evening.tap({ type: 'browse', step: 1 });
      const [shown, after] = [nextVariation(evening.state, beat), lineOf(evening.state, beat)];
      if (isSame(shown.hand, old.hand)) continue;
      const isLate = line < beat + 8;
      expect(after).toBe(isLate ? line + 32 : line);
      const isOtherWay = shown.room !== old.room || old.way === 'guest';
      if (!isLate && !isOtherWay) expect(shown.way).toBe(old.way);
      counts[isLate ? 'later' : 'same']++;
    }
    expect(counts.same).toBeGreaterThan(40);
    expect(counts.later).toBeGreaterThan(3);
  });
});

describe('another song for one part', () => {
  it('leaves the other parts as they are, but what cannot stay with it', () => {
    let count = 0;
    for (const seed of seeds(25))
      for (const part of PARTS) {
        const evening = begun(seed);
        const { hand } = shownIn(evening);
        evening.tap({ type: 'swap', part });
        const { hand: other, style, room } = shownIn(evening);
        if (isSame(other, hand)) continue;
        count++;
        expect(songAt(other, part)).not.toBe(songAt(hand, part));
        const goAlong: Partial<Record<Part, readonly Part[]>> = {
          drums: ['hats'],
          bed: ['voice', 'riff'],
        };
        for (const each of PARTS)
          if (each !== part && !goAlong[part]?.includes(each))
            expect(songAt(other, each)).toBe(songAt(hand, each));
        expect(misfits(pack, { hand: other, style, room })).toEqual([]);
      }
    expect(count).toBeGreaterThan(120);
  });

  it('takes the hats along with the drums when they are of one song', () => {
    for (const seed of seeds(20)) {
      const evening = begun(seed);
      const { hand } = shownIn(evening);
      const isOne = songAt(hand, 'hats') === songAt(hand, 'drums');
      evening.tap({ type: 'swap', part: 'drums' });
      const other = shownIn(evening).hand;
      const moved = songAt(other, 'hats') !== songAt(hand, 'hats');
      const mate = [...pack.loops.values()].some(
        ({ layer, songId }) => layer === 'hats' && songId === songAt(other, 'drums'),
      );
      expect(moved).toBe(isOne && mate);
    }
  });

  it('goes through all songs that fit before the first one is back', () => {
    for (const part of PARTS) {
      const evening = begun(6, ['house']);
      const seen: (string | undefined)[] = [songAt(shownIn(evening).hand, part)];
      do {
        evening.tap({ type: 'swap', part });
        seen.push(songAt(shownIn(evening).hand, part));
      } while (seen.at(-1) !== seen[0] && seen.length < 60);
      expect(seen.at(-1)).toBe(seen[0]);
      const round = seen.slice(0, -1);
      expect(new Set(round).size).toBe(round.length);
      expect(round.length).toBeGreaterThan(3);
    }
  });

  it('stays when the listener looks at another variation and comes back', () => {
    const evening = begun(7);
    evening.tap({ type: 'swap', part: 'voice' });
    const { hand } = shownIn(evening);
    evening.tap({ type: 'browse', step: 1 });
    evening.tap({ type: 'browse', step: -1 });
    expect(shownIn(evening).hand).toEqual(hand);
  });
});

describe('a song that was swapped in', () => {
  it.each(['perc', 'riff', 'voice'] as const)(
    'is heard in the variation that it was chosen for: %s, 120 times',
    (part) => {
      const missing: string[] = [];
      let count = 0;
      for (let seed = 1; count < 120 && seed < 500; seed++) {
        const evening = begun(3000 + seed, [STYLES[seed % STYLES.length]!], 60 + (seed % 9) * 30);
        const { hand } = shownIn(evening);
        evening.tap({ type: 'swap', part });
        const { hand: chosen } = shownIn(evening);
        const song = songAt(chosen, part);
        if (!song || song === songAt(hand, part)) continue;
        evening.goOn(300, 5);
        const { chapters, lines } = evening.state;
        const i = chapters.findIndex((chapter) => isSame(chapter.hand, chosen));
        const end = chapters[i + 1]?.from;
        if (i < 0 || end === undefined) continue;
        count++;
        const isHeard = lines.some(({ from, stack }) => {
          const sound = stack[part];
          const isIn = from >= chapters[i]!.from && from < end;
          return isIn && sound !== undefined && songOf(pack, sound) === song;
        });
        if (!isHeard) missing.push(`${chapters[i]!.style} ${seed}`);
      }
      expect(count).toBe(120);
      // Hardly ever a voice has to rest for as long as its variation lasts, or nothing of it fits any more.
      expect(missing.length, missing.join()).toBeLessThanOrEqual(0.02 * count);
    },
  );

  it('begins with the bars that its own singer fits over, also where the pack lists others first', () => {
    const file = fakePackFile();
    const bands = file.loops.filter(({ layer }) => layer === 'band');
    const isFirst = (bed: string) => {
      const { songId } = bands.find((band) => band.bed === bed)!;
      const all = bands.filter((band) => band.songId === songId).map((band) => band.bed);
      return new Set(all).size > 1 && all[0] === bed;
    };
    const loops = file.loops.map((loop) => {
      const later = loop.over?.filter((bed) => !isFirst(bed)) ?? [];
      return loop.layer === 'voice' && later.length ? { ...loop, over: later } : loop;
    });
    const others = parsePack({ ...file, loops })!;
    const voices = [...others.loops.values()].filter(({ layer }) => layer === 'voice');
    const isSung = (song: string, bed: string) =>
      voices.some(({ id, songId }) => songId === song && fitsOver(others, id, bed));
    let count = 0;
    for (const seed of seeds(60)) {
      const locked = [STYLES[seed % STYLES.length]!];
      const evening = new FakeEvening({ pack: others, seed, nights: [], locked });
      evening.start();
      evening.goOn(20);
      const songNow = () => songOf(others, bedOf(others, shownIn(evening).hand.beds[0]).band);
      for (let i = 0; i < 6; i++) {
        const before = songNow();
        evening.tap({ type: 'swap', part: 'bed' });
        const [first, second] = shownIn(evening).hand.beds;
        const song = songNow();
        if (song === before || isSung(song, first) === isSung(song, second)) continue;
        expect(isSung(song, first), `night ${seed}`).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  it('is remembered as chosen by the listener, also on the way back from another variation', () => {
    const evening = begun(7);
    evening.tap({ type: 'swap', part: 'voice' });
    evening.tap({ type: 'swap', part: 'perc' });
    expect(evening.state.next.swapped).toEqual(['voice', 'perc']);
    evening.tap({ type: 'browse', step: 1 });
    expect(evening.state.next.swapped ?? []).toEqual([]);
    evening.tap({ type: 'browse', step: -1 });
    expect(evening.state.next.swapped).toEqual(['voice', 'perc']);
    const { hand } = evening.state.next;
    evening.goOn(200, 5);
    const chapter = evening.state.chapters.find((each) => isSame(each.hand, hand));
    expect(chapter?.swapped).toEqual(['voice', 'perc']);
    // The one after it is the choice of the DJ again.
    expect(evening.state.chapters.at(-1)!.swapped ?? []).toEqual([]);
  });

  it('counts for nothing once another genre is locked in', () => {
    const evening = begun(7, ['rock']);
    evening.tap({ type: 'swap', part: 'perc' });
    evening.tap({ type: 'lock', styles: ['house'] });
    expect(evening.state.next.style).toBe('house');
    expect(evening.state.next.swapped ?? []).toEqual([]);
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
