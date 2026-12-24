import { describe, expect, it } from 'vitest';
import type { DeckView, SessionView } from '../../app/view.ts';
import { Change } from './change.ts';
import { Cue, cueIn } from './cue.ts';

/** In a song at 120 BPM a bar takes two seconds. */
const at = (
  bar: number,
  facts: Partial<DeckView> = {},
  phase: SessionView['phase'] = 'CRUISING',
): Pick<SessionView, 'phase' | 'live'> => {
  const beatsPerBar = facts.beatsPerBar ?? 4;
  const live: DeckView = {
    ...{ track: { id: 'a', title: 'a' }, ready: true, positionS: 0, lengthS: 200, mixWindow: null },
    ...{ beat: bar * beatsPerBar, bpm: 120, beatsPerBar, liftBars: [24] },
    ...facts,
  };
  return { phase, live };
};
const [SHORT_S, SOME_S, LONG_S] = [44, 46, 81];
/** Just not long enough for a moment without a chorus. */
const NEARLY_S = 79;

describe('the moment for another figure', () => {
  it('is the first beat of a chorus, known in the bar before it', () => {
    expect(cueIn(at(22.9), SOME_S)).toBeNull();
    expect(cueIn(at(23), SOME_S)).toBeCloseTo(2);
    expect(cueIn(at(23.25), SOME_S)).toBeCloseTo(1.5);
    expect(cueIn(at(24), SOME_S)).toBeNull();
  });

  it('is no moment that was noticed too late', () => {
    // The figure needs half a second to go, also in a fast song.
    for (const bpm of [60, 120, 200])
      for (let bar = 23; bar < 24; bar += 0.02) {
        const inS = cueIn(at(bar, { bpm }), SOME_S);
        if (inS !== null) expect(inS).toBeGreaterThan(0.54);
      }
    expect(cueIn(at(23.35), SOME_S)).not.toBeNull();
    expect(cueIn(at(23.45), SOME_S)).toBeNull();
  });

  it('counts the bars of a waltz in threes', () => {
    expect(cueIn(at(23, { beatsPerBar: 3 }), SOME_S)).toBeCloseTo(1.5);
  });

  it('does not come before somebody has enjoyed the one that is there', () => {
    expect(cueIn(at(23), SHORT_S)).toBeNull();
  });

  it('is the next group of eight bars once the figure has been there for long', () => {
    expect(cueIn(at(31), NEARLY_S)).toBeNull();
    expect(cueIn(at(31), LONG_S)).toBeCloseTo(2);
    expect(cueIn(at(30), LONG_S)).toBeNull();
    expect(cueIn(at(27), LONG_S)).toBeNull();
  });

  it('waits even then for a chorus that is near, but not for one that is far', () => {
    expect(cueIn(at(15), LONG_S)).toBeNull();
    expect(cueIn(at(23), LONG_S)).toBeCloseTo(2);
    expect(cueIn(at(7), LONG_S)).toBeCloseTo(2);
    // From bar 7 on it counts, and there the chorus is 15 or 17 bars away.
    expect(cueIn(at(7, { liftBars: [22] }), LONG_S)).toBeNull();
    expect(cueIn(at(7, { liftBars: [24] }), LONG_S)).not.toBeNull();
  });

  it('is never in a mix, or right before one, as the cables show it', () => {
    for (const phase of ['PHASE_LOCKING', 'TRANSITIONING', 'HOLD_LOOP'] as const)
      expect(cueIn(at(23, {}, phase), LONG_S)).toBeNull();
    expect(cueIn({ phase: 'IDLE', live: null }, LONG_S)).toBeNull();
  });

  it('is any moment, but not a soon one, in a song without a clear beat', () => {
    const drone = { beat: null, bpm: null, liftBars: [] };
    expect(cueIn(at(0, drone), NEARLY_S)).toBeNull();
    expect(cueIn(at(0, drone), LONG_S)).toBe(1);
  });
});

describe('the hand of the DJ on the figure', () => {
  /** The figure has been there for long when it begins, and this is when the next group of eight bars does. */
  const [FROM_MS, LINE_MS, TO_MS] = [100_000, 107_000, 112_000];
  const PICTURE_MS = 1000 / 60;
  interface Moment {
    phase?: SessionView['phase'];
    /** So much of the time so far the sound stood still. */
    stoodMs?: number;
    audible?: boolean;
    mayChange?: boolean;
    /** No view comes now. */
    isAway?: boolean;
    beat?: null;
  }
  /** Plays a few bars at 120 BPM, with a view ten times a second, and tells when another figure begins to come. */
  function play(momentAt: (nowMs: number) => Moment, lagMs = 0) {
    const [change, cue] = [new Change<string>('one', 0), new Cue()];
    let [view, viewMs] = [at(0), -Infinity];
    let cameMs: number | null = null;
    const ways: number[] = [];
    for (let nowMs = FROM_MS; nowMs < TO_MS; nowMs += PICTURE_MS) {
      const moment = momentAt(nowMs);
      const { phase, stoodMs = 0, audible = true, mayChange = true, isAway = false } = moment;
      const playedMs = nowMs - LINE_MS - stoodMs;
      if (!isAway && nowMs - viewMs >= 100) {
        const positionS = 100 + playedMs / 1000;
        const beat = moment.beat === null ? { beat: null, bpm: null } : {};
        view = at(8 + playedMs / 2000, { positionS, liftBars: [], ...beat }, phase);
        cue.look(view, (viewMs = nowMs));
      }
      cue.direct(change, 'two', view, { audible, mayChange }, nowMs, lagMs);
      change.step(nowMs);
      ways.push(change.way);
      if (change.shown === 'two' && change.way > 0) cameMs ??= nowMs;
    }
    return { cameMs, ways, change };
  }
  /** On the first picture after the beat. */
  const expectOn = (cameMs: number | null, beatMs: number) => {
    expect(cameMs).toBeGreaterThanOrEqual(beatMs);
    expect(cameMs).toBeLessThan(beatMs + 2 * PICTURE_MS);
  };

  it('brings the next one on the beat as it is heard', () => {
    for (const lagMs of [0, 200, 600]) expectOn(play(() => ({}), lagMs).cameMs, LINE_MS + lagMs);
    expect(play(() => ({ mayChange: false })).cameMs).toBeNull();
  });

  it('goes through with it when the DJ plans its next mix on that beat, however late it is heard', () => {
    for (const lagMs of [0, 100, 200, 600]) {
      const plan = (nowMs: number): Moment => (nowMs < LINE_MS ? {} : { phase: 'PHASE_LOCKING' });
      const { cameMs, ways } = play(plan, lagMs);
      expectOn(cameMs, LINE_MS + lagMs);
      // It never comes back from its way out.
      const goes = ways.slice(0, ways.indexOf(0));
      expect(goes).toEqual([...goes].sort((a, b) => a - b));
    }
  });

  it('leaves the beat to a mix that somebody asks for', () => {
    for (const askedMs of [LINE_MS - 1800, LINE_MS - 1000, LINE_MS - 500])
      for (const lagMs of [0, 300]) {
        const { cameMs, ways, change } = play((nowMs) => {
          if (nowMs < askedMs) return {};
          return { phase: nowMs < LINE_MS ? 'PHASE_LOCKING' : 'TRANSITIONING' };
        }, lagMs);
        expect(cameMs).toBeNull();
        expect(Math.max(...ways)).toBeGreaterThan(1);
        expect(change).toMatchObject({ shown: 'one', way: 1, runs: false });
      }
  });

  it('waits out a pause, and the moment that a phone needs after it', () => {
    for (const wakesMs of [0, 100, 500]) {
      const [stopsMs, playsMs] = [LINE_MS - 1700, LINE_MS + 300];
      const { cameMs, ways } = play((nowMs) => ({
        audible: nowMs < stopsMs || nowMs >= playsMs,
        // The clock runs on a little until the sound has stopped.
        stoodMs: Math.min(Math.max(0, nowMs - stopsMs - 15), playsMs + wakesMs - stopsMs - 15),
      }));
      expectOn(cameMs, LINE_MS + playsMs + wakesMs - stopsMs - 15);
      const inPause = ways.slice(0, Math.round((playsMs - FROM_MS) / PICTURE_MS));
      expect(inPause.at(-1)).toBe(1);
    }
  });

  it('is on the beat or not at all when a page comes back that heard nothing for a while', () => {
    let came = 0;
    for (const oldMs of [300, 500, 900])
      for (let backMs = LINE_MS - 2000; backMs < LINE_MS; backMs += 50) {
        const { cameMs } = play((nowMs) => ({
          mayChange: nowMs >= backMs,
          isAway: nowMs > backMs - oldMs && nowMs < backMs + 80,
        }));
        if (cameMs === null) continue;
        expectOn(cameMs, LINE_MS);
        came++;
      }
    expect(came).toBeGreaterThan(30);
  });

  it('needs no beat in a song without a clear one', () => {
    const { cameMs } = play(() => ({ beat: null }));
    expect(cameMs).toBeGreaterThan(FROM_MS);
    expect(cameMs).toBeLessThan(FROM_MS + 1500);
  });
});
