// Taps on Guest at any moment and in every genre, judged by the scores alone, so by what a listener would hear. Around the
// line on which the next variation comes: `taps-guest-next.test.ts`.
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../lib/random.ts';
import { isSame } from '../lib/same.ts';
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
import { fitsOver, hostsOf } from './hand.ts';
import { canCallGuest, isGuest, wantsOf, type JamState } from './jam.ts';
import { isOneHome, STYLES, type SoundId } from './loops.ts';
import type { Beat } from './score.ts';

const pack = fakePack();
const night = (seed: number) => ({ pack, seed, nights: [] });

describe('200 taps on Guest at any moment', () => {
  const random = seededRandom(4);
  const tries = moments(night(30000), 200, random).map((moment) => {
    const { bar, beat } = moment;
    const before = moment.evening.state;
    const isStranger = (state: JamState, at: Beat, id: string | undefined) =>
      id !== undefined && isGuest(state, id, at);
    const { voice, riff } = lineAt(before, beat).stack;
    const wasHere = isStranger(before, beat, voice) || isStranger(before, beat, riff);
    const heard = heardAfter(moment, { type: 'guest' }, 60);
    const after = moment.evening.state;
    const guestAt = (at: Beat) => {
      const { voice: singer, riff: player } = soundsAt(heard, at);
      return [singer, player].find((id) => isStranger(after, at, id));
    };
    return { bar, beat, wasHere, isAway: isBetween(before, bar), guestAt, after };
  });
  const calls = tries.filter(({ wasHere, isAway }) => !wasHere && !isAway);

  it('bring a voice or a riff of another song within 4 bars, for 8 bars at least', () => {
    expect(calls.length).toBeGreaterThan(60);
    let answered = 0;
    for (const { bar, guestAt, after } of calls) {
      const from = firstBeat(bar, (at) => guestAt(at) !== undefined);
      if (from > bar + 12) continue;
      answered++;
      const isGone = (at: Beat) => !guestAt(at) && phraseAt(after, at).ending === 'none';
      const to = firstBeat(from, isGone);
      const isMoved = chapterAt(after, to) !== chapterAt(after, from) || isHinge(after, to);
      if (!isMoved) expect(to - from).toBeGreaterThanOrEqual(30);
    }
    expect(answered).toBeGreaterThan(0.9 * calls.length);
  });

  it('bring one of another genre in the tempo that plays, but where no other one has that', () => {
    let count = 0;
    for (const { bar, guestAt, after } of calls) {
      const from = firstBeat(bar, (at) => guestAt(at) !== undefined);
      if (from > bar + 12) continue;
      const plays = chapterAt(after, from);
      const hosts = hostsOf(pack, plays);
      const guest = pack.loops.get(guestAt(from)!)!;
      expect(hosts.some((host) => isOneHome(host, guest))).toBe(true);
      if (guest.style !== plays.style || hosts.length === 1) count++;
    }
    expect(count).toBeGreaterThan(0.85 * calls.length);
  });

  it('send one away that is there already', () => {
    const goodbyes = tries.filter(({ wasHere }) => wasHere);
    expect(goodbyes.length).toBeGreaterThan(5);
    for (const { beat, guestAt } of goodbyes) expect(guestAt(beat)).toBeUndefined();
  });
});

/** Moments in evenings of one genre each and of all of them, and with the Mac there or away. */
const guestMoments = (count: number, isAway: boolean) =>
  Array.from({ length: count }, (_, i) => {
    const style = STYLES[i % (STYLES.length + 1)];
    const evening = new (isAway ? CutOffEvening : FakeEvening)({
      ...night(50_000 + i),
      locked: style ? [style] : [],
    });
    evening.start();
    evening.goOn(40 + ((i * 37) % 400));
    return { evening, state: evening.state, moment: momentOf(evening) };
  });
/**
 * The first so many of those with the Mac there. Their evenings are played once for all tests, which is most of the
 * work, and each test taps on copies.
 */
const guestMomentsThere = (count: number) => {
  played ??= guestMoments(600, false);
  return played.slice(0, count).map((each) => ({ ...each, evening: each.evening.fork() }));
};
let played: ReturnType<typeof guestMoments> | undefined;
/** The Mac is away, and beside what plays only one loop in forty is left. */
class CutOffEvening extends FakeEvening {
  override get atHand(): ReadonlySet<SoundId> {
    const { pack: all, seed } = this.state;
    const left = [...all.loops.keys()].filter((_, i) => i % 40 === seed % 40);
    return new Set([...wantsOf(this.state, this.nowFrame), ...left]);
  }
}
const guestTap = { type: 'guest' } as const;

describe('Guest in one genre after the other', () => {
  it('only ever is of a style that is a host of the one that plays', () => {
    const strangers: string[] = [];
    let count = 0;
    for (const { evening } of guestMomentsThere(300)) {
      evening.tap(guestTap);
      const { asked, holds } = evening.state;
      const call = asked.find(({ tap }) => tap.type === 'guest');
      const sound = holds.find(({ layer }) => layer === call?.layer)?.sound;
      if (!call || !sound) continue;
      count++;
      const plays = chapterAt(evening.state, call.from);
      const guest = pack.loops.get(sound)!;
      if (!hostsOf(pack, plays).some((host) => isOneHome(host, guest)))
        strangers.push(`${guest.style} in ${plays.style} ${plays.room}`);
    }
    expect(count).toBeGreaterThan(200);
    expect(strangers).toEqual([]);
  });

  it('leaves before its 8 bars are over only where no other one could stay either', () => {
    const missed: string[] = [];
    let count = 0;
    for (const { evening, state } of guestMomentsThere(600)) {
      evening.tap(guestTap);
      const call = evening.state.asked.find(({ tap }) => tap.type === 'guest');
      const sound = evening.state.holds.find(({ layer }) => layer === call?.layer)?.sound;
      if (!call || !sound) continue;
      const { from } = call;
      const { bed } = lineAt(state, from);
      const soon = state.lines.filter((line) => line.from > from && line.from < from + 32);
      const isNew = (line: (typeof soon)[number]) =>
        line.bed !== bed && !chapterAt(state, line.from).hand.beds.includes(bed);
      const second = soon.find(isNew)?.bed;
      if (!second) continue;
      count++;
      const canStay = (id: SoundId) => fitsOver(pack, id, bed) && fitsOver(pack, id, second);
      if (canStay(sound)) continue;
      const hosts = hostsOf(pack, chapterAt(state, from));
      const better = [...pack.loops.values()].filter(
        (loop) =>
          (loop.layer === 'voice' || loop.layer === 'riff') &&
          hosts.some((host) => isOneHome(host, loop)) &&
          isGuest(state, loop.id, from) &&
          canStay(loop.id),
      );
      if (better.length)
        missed.push(`${sound} at ${from}: ${better.map(({ id }) => id).join(' ')}`);
    }
    expect(count).toBeGreaterThan(20);
    expect(missed).toEqual([]);
  });

  it.each([
    ['there', false],
    ['away', true],
  ] as const)('can be tapped exactly where it does something, with the Mac %s', (_, isAway) => {
    const count = { can: 0, cannot: 0 };
    for (const { evening, state, moment } of isAway
      ? guestMoments(300, true)
      : guestMomentsThere(300)) {
      const can = canCallGuest(state, evening, moment);
      evening.tap(guestTap);
      const wishesOf = ({ holds, waiting }: JamState) => [holds, waiting];
      expect(can).toBe(!isSame(wishesOf(evening.state), wishesOf(state)));
      count[can ? 'can' : 'cannot']++;
    }
    expect(count.can).toBeGreaterThan(30);
    if (isAway) expect(count.cannot).toBeGreaterThan(30);
  });

  it('can be tapped while one is on its way, and while it waits for its loop', () => {
    for (const { evening, state, moment } of guestMomentsThere(40)) {
      if (!canCallGuest(state, evening, moment)) continue;
      evening.tap(guestTap);
      // Not even a Mac that is gone by now changes that: it can still be sent away.
      const nothing = { ready: new Set<SoundId>(), atHand: new Set<SoundId>() };
      expect(canCallGuest(evening.state, nothing, momentOf(evening))).toBe(true);
      const waiting = [{ tap: guestTap, sounds: [] }];
      expect(canCallGuest({ ...state, holds: [], waiting }, nothing, moment)).toBe(true);
    }
  });

  it('cannot be tapped before the start', () => {
    const evening = new FakeEvening(night(1));
    expect(canCallGuest(evening.state, evening, momentOf(evening))).toBe(false);
  });
});
