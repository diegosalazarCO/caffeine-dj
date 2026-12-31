// What the listener makes of the card of what comes next: another variation, another song for one part, and what is
// heard of it. When it comes is in `wishes.test.ts`.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
import { phraseAt } from './course.ts';
import { FakeEvening } from './fake-evening.ts';
import { lineOf, momentOf, moments, playedFor, shownIn } from './fake-moments.ts';
import { fakePack, fakePackFile } from './fake-pack.ts';
import { baseOf, basesOf, bedOf, fitsOver, songOf, soundOf } from './hand.ts';
import { canBrowse, nextVariation, type Hand, type Variation } from './jam.ts';
import { homesIn, isOneHome, parsePack, PARTS, STYLES, type Part, type StyleId } from './loops.ts';
import { misfits } from './measures.ts';

const pack = fakePack();
const night = (seed: number, locked: readonly StyleId[] = []) => ({
  ...{ pack, seed, nights: [] },
  locked,
});
const begun = (seed: number, locked: readonly StyleId[] = [], seconds = 20) =>
  playedFor(night(seed, locked), seconds);
const songAt = (hand: Hand, part: Part) => {
  const sound = soundOf(pack, hand, part);
  return sound && songOf(pack, sound);
};
const canGoBack = (evening: FakeEvening) => {
  const all = new Set(pack.loops.keys());
  return canBrowse(evening.state, -1, { ready: all, atHand: all }, momentOf(evening));
};
const seeds = (count: number) => Array.from({ length: count }, (_, i) => 1 + i);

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
