import { describe, expect, it } from 'vitest';
import type { DeckView } from '../../app/view.ts';
import type { TrackProfile } from '../../core/profile.ts';
import type { Movement } from './dance.ts';
import { Dancer, type Look } from './dancer.ts';

/** 120 BPM, so that a beat takes 500 ms. */
const BEAT_MS = 500;
const deck = (id: string, beat: number | null, facts: Partial<DeckView> = {}): DeckView => ({
  track: { id, title: id },
  ready: true,
  positionS: 0,
  beat,
  bpm: beat === null ? null : 60_000 / BEAT_MS,
  beatsPerBar: 4,
  liftBars: [],
  lengthS: 200,
  mixWindow: null,
  ...facts,
});
const alone = (ms: number): Look => ({
  phase: 'CRUISING',
  live: deck('one', ms / BEAT_MS),
  next: deck('other', null),
  mix: null,
});
const calm = (): Look => ({
  phase: 'CRUISING',
  live: deck('slow', null),
  next: null,
  mix: null,
});
/** Eight seconds long. */
const mixFrom = (startMs: number, ms: number) => ({ share: (ms - startMs) / 8000, lengthS: 8 });

/** Looks ten times a second and draws about sixty times, like the page. */
function dance(dancer: Dancer, lookAt: (ms: number) => Look, fromMs: number, toMs: number) {
  const frames: { ms: number; movement: Movement }[] = [];
  for (let ms = fromMs; ms < toMs; ms += 20) {
    if (ms % 100 === 0) dancer.look(lookAt(ms), ms);
    frames.push({ ms, movement: dancer.movementAt(ms) });
  }
  return frames;
}
/** One that has danced for two seconds. */
function awake(lookAt: (ms: number) => Look = alone) {
  const dancer = new Dancer();
  dancer.setAwake(true, 0);
  dance(dancer, lookAt, 0, 2000);
  return dancer;
}
/** During a pause the page draws until the leg is at rest, and has nothing new to tell. */
function rest(dancer: Dancer, fromMs: number, toMs: number) {
  let movement = dancer.movementAt(fromMs);
  for (let ms = fromMs; ms < toMs; ms += 20) movement = dancer.movementAt(ms);
  return movement;
}
const pushOf = ({ live }: Movement) => live!.prepare([0.2])(0)(0)[0];
/** How a cable is pushed at its very top, where the beat strikes first. */
const topOf = (ripple: Movement['live']) => ripple!.prepare([0])(0)(0);
const strengthOf = ({ live }: Movement) => Math.hypot(...topOf(live));
const largestStep = (values: readonly number[]) =>
  Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i]!)));

describe('a song with a clear beat', () => {
  it('has the foot on the floor on every beat, and in the air before it', () => {
    const lifts = new Map(
      dance(awake(), alone, 2000, 4000).map(({ ms, movement }) => [ms, movement.lift]),
    );
    for (const beatMs of [2000, 2500, 3000, 3500]) {
      expect(lifts.get(beatMs)).toBeCloseTo(0);
      expect(lifts.get(beatMs + 360)).toBeGreaterThan(0.4);
    }
  });

  it('waits for slow headphones', () => {
    const [near, far] = [awake(), awake()];
    for (let ms = 2000; ms < 2500; ms += 20) {
      if (ms % 100 === 0) for (const dancer of [near, far]) dancer.look(alone(ms), ms);
      far.movementAt(ms, 200);
    }
    // At 2.36 s the foot is in the air, and whoever hears that 0.2 s later sees it then.
    const { lift } = near.movementAt(2360);
    expect(lift).toBeGreaterThan(0.4);
    expect(far.movementAt(2560, 200).lift).toBeCloseTo(lift);
  });

  it('moves on between two looks without a jump', () => {
    const frames = dance(awake(), alone, 2000, 6000).map(({ movement }) => movement);
    expect(largestStep(frames.map(pushOf))).toBeLessThan(0.45);
    expect(largestStep(frames.map(({ turn }) => turn))).toBeLessThan(0.2);
    // 200 frames, and only 40 looks.
    expect(new Set(frames.map(pushOf)).size).toBeGreaterThan(150);
  });

  it.each([3, 4] as const)('starts each bar of %i beats with more than a beat', (beatsPerBar) => {
    const inBars = (ms: number): Look => ({
      ...alone(ms),
      live: deck('one', ms / BEAT_MS, { beatsPerBar }),
    });
    const movements = new Map(
      dance(awake(inBars), inBars, 2000, 8000).map(({ ms, movement }) => [ms, movement]),
    );
    const onBeat = (beat: number) => movements.get(beat * BEAT_MS)!;
    const liftBefore = (beat: number) => movements.get(beat * BEAT_MS - 140)!.lift;
    for (const first of [beatsPerBar * 2, beatsPerBar * 3])
      for (let beat = 1; beat < beatsPerBar; beat++) {
        expect(strengthOf(onBeat(first))).toBeGreaterThan(1.8 * strengthOf(onBeat(first + beat)));
        expect(liftBefore(first)).toBeGreaterThan(1.3 * liftBefore(first + beat));
      }
  });

  it('turns to both sides, slowly', () => {
    const turns = dance(awake(), alone, 2000, 18_000).map(({ movement }) => movement.turn);
    expect(Math.max(...turns)).toBeGreaterThan(19);
    expect(Math.min(...turns)).toBeLessThan(-19);
  });
});

describe('feet in the air', () => {
  /** When a foot is down, in beats of a song that goes this fast. */
  const lowsAt = (bpm: number, foot: 'nod' | 'slowNod') => {
    const beatMs = 60_000 / bpm;
    const look = (ms: number) => ({ ...alone(ms), live: deck('one', ms / beatMs, { bpm }) });
    const frames = dance(awake(look), look, 2000, 12_000);
    return frames
      .filter(({ movement }, i) => {
        const at = movement[foot];
        return at < frames[i - 1]?.movement[foot]! && at <= frames[i + 1]?.movement[foot]!;
      })
      .map(({ ms }) => ms / beatMs);
  };
  const paceOf = (lows: readonly number[]) => (lows.at(-1)! - lows[0]!) / (lows.length - 1);

  it('come down with every beat, and the one below with every other', () => {
    const lows = lowsAt(120, 'nod');
    for (const beat of lows) expect(Math.abs(beat - Math.round(beat))).toBeLessThan(0.05);
    expect(paceOf(lows)).toBeCloseTo(1, 1);
    expect(paceOf(lowsAt(120, 'slowNod'))).toBeCloseTo(2, 1);
  });

  it('take two beats in a fast song, or they would tremble', () => {
    expect(paceOf(lowsAt(174, 'nod'))).toBeCloseTo(2, 1);
    expect(paceOf(lowsAt(174, 'slowNod'))).toBeCloseTo(4, 1);
  });

  it('take their pace from the song itself, though a mix brings it in at the tempo of the last one', () => {
    /** The first song goes at 120 BPM, and so does the next one as long as they are mixed. */
    const paceAfterMix = (bpm: number) => {
      const profile = { grid: { bpm } } as TrackProfile;
      const other = (beat: number, heard: number) => {
        const { track, ...heardNow } = deck('other', beat, { bpm: heard });
        return { ...heardNow, track: { ...track, profile } };
      };
      const mixed = (ms: number): Look => ({
        ...{ phase: 'TRANSITIONING', live: alone(ms).live },
        ...{ next: other(ms / BEAT_MS, 120), mix: mixFrom(2000, ms) },
      });
      const beatAt = (ms: number) => 20 + ((ms - 10_000) * bpm) / 60_000;
      const after = (ms: number): Look => ({ ...alone(ms), live: other(beatAt(ms), bpm) });
      const dancer = awake();
      dance(dancer, mixed, 2000, 10_000);
      const frames = dance(dancer, after, 10_000, 20_000);
      const lows = frames.filter(({ movement }, i) => {
        const before = frames[i - 1]?.movement.nod ?? 0;
        return movement.nod < before && movement.nod <= (frames[i + 1]?.movement.nod ?? 1);
      });
      return paceOf(lows.map(({ ms }) => beatAt(ms)));
    };
    expect(paceAfterMix(174)).toBeCloseTo(2, 1);
    expect(paceAfterMix(100)).toBeCloseTo(1, 1);
  });

  it('do not jump when the tempo of a song passes the one from which they take two beats', () => {
    // It goes up from 131 to 133 BPM within ten seconds.
    const bpmAt = (ms: number) => 131 + ms / 5000;
    const beatAt = (ms: number) => (131 * ms + (ms * ms) / 10_000) / 60_000;
    const faster = (ms: number) => ({
      ...alone(ms),
      live: deck('one', beatAt(ms), { bpm: bpmAt(ms) }),
    });
    const frames = dance(awake(faster), faster, 2000, 10_000).map(({ movement }) => movement);
    expect(largestStep(frames.map(({ nod }) => nod))).toBeLessThan(0.2);
    expect(largestStep(frames.map(({ roll }) => roll))).toBeLessThan(0.15);
  });

  it('swing to one side and to the other in each bar', () => {
    const rolls = dance(awake(), alone, 2000, 4000).map(({ movement }) => movement.roll);
    expect(Math.max(...rolls)).toBeGreaterThan(0.9);
    expect(Math.min(...rolls)).toBeLessThan(-0.9);
  });

  it('move slowly and softly when a song has no clear beat', () => {
    const nods = dance(awake(calm), calm, 2000, 12_000).map(({ movement }) => movement.nod);
    expect(Math.max(...nods)).toBeGreaterThan(0.2);
    expect(largestStep(nods)).toBeLessThan(0.02);
  });
});

it('sways slowly without a tap when a song has no clear beat', () => {
  const frames = dance(awake(calm), calm, 2000, 8000).map(({ movement }) => movement);
  expect(frames.every(({ lift }) => lift === 0)).toBe(true);
  const pushes = frames.map(pushOf);
  expect(Math.max(...pushes) - Math.min(...pushes)).toBeGreaterThan(0.8);
  expect(largestStep(pushes)).toBeLessThan(0.02);
});

it('knows from its first look how fast a song goes', () => {
  const dancer = awake();
  const lifts = [850, 700, 500].map((beatMs) => {
    dancer.look({ ...calm(), live: deck(`every ${beatMs}`, 4, { bpm: 60_000 / beatMs }) }, 2000);
    return [dancer.movementAt(2000 + beatMs).lift, dancer.movementAt(2000 + 0.75 * beatMs).lift];
  });
  for (const [onBeat, before] of lifts) {
    expect(onBeat).toBeCloseTo(0);
    expect(before).toBeGreaterThan(0.4);
  }
});

it('starts softly', () => {
  const dancer = new Dancer();
  dancer.setAwake(true, 0);
  const strengths = dance(dancer, alone, 0, 600).map(({ movement }) =>
    movement.live ? strengthOf(movement) : 0,
  );
  expect(strengths[0]).toBe(0);
  expect(strengths[2]).toBeLessThan(0.1);
  // The first beat of a bar, and only 60 ms after the start.
  expect(largestStep(strengths)).toBeLessThan(0.1);
});

describe('standing still', () => {
  it('comes to rest soon after a pause, and has nothing more to draw', () => {
    const dancer = awake();
    dancer.setAwake(false, 2000);
    expect(dancer.moving).toBe(true);
    const last = rest(dancer, 2000, 2500);
    expect(dancer.moving).toBe(false);
    expect(last).toMatchObject({ lift: 0, live: null, next: null });
    expect(dancer.movementAt(9000).turn).toBe(last.turn);
  });

  it('goes on from there without a jump, on the beat of the song', () => {
    const dancer = awake();
    dancer.setAwake(false, 2000);
    const { turn } = rest(dancer, 2000, 2500);
    // An hour later. The song stood still, so it goes on with beat 4.
    const later = 3_600_000;
    const resumed = (ms: number) => alone(ms - later + 2000);
    dancer.setAwake(true, later);
    const frames = dance(dancer, resumed, later, later + 2000);
    expect(Math.abs(frames[0]!.movement.turn - turn)).toBeLessThan(0.2);
    expect(frames.find(({ ms }) => ms === later + 1500)!.movement.lift).toBeCloseTo(0);
    expect(frames.find(({ ms }) => ms === later + 1360)!.movement.lift).toBeGreaterThan(0.4);
  });
});

it.each([100, 200, 300, 400])('is on the beat again after a pause of %i ms', (pauseMs) => {
  const dancer = awake();
  dancer.setAwake(false, 2000);
  rest(dancer, 2000, 2000 + pauseMs);
  const late = (ms: number) => alone(ms - pauseMs);
  // As in the page: first the look, then the word that there is sound.
  dancer.look(late(2000 + pauseMs), 2000 + pauseMs);
  dancer.setAwake(true, 2000 + pauseMs);
  const frames = dance(dancer, late, 2000 + pauseMs, 4000 + pauseMs);
  for (const beatMs of [2500, 3000, 3500]) {
    const lift = (ms: number) => frames.find((frame) => frame.ms === ms + pauseMs)!.movement.lift;
    expect(lift(beatMs)).toBeLessThan(0.02);
    expect(lift(beatMs + 360)).toBeGreaterThan(0.3);
  }
});

it('is on the beat a moment after the sound, when a phone needs time to bring that back', () => {
  const dancer = awake();
  dancer.setAwake(false, 2000);
  rest(dancer, 2000, 5000);
  dancer.setAwake(true, 5000);
  // A slow song, and a third of a second without a sound.
  const slow = (ms: number): Look => ({
    ...alone(0),
    live: deck('one', 4 + Math.max(0, ms - 5330) / 850, { bpm: 60_000 / 850 }),
  });
  const frames = dance(dancer, slow, 5000, 8000);
  const lift = (ms: number) => frames.find((frame) => frame.ms === ms)!.movement.lift;
  // Beats 5, 6 and 7.
  for (const beatMs of [6180, 7030, 7880].map((ms) => Math.ceil(ms / 20) * 20)) {
    expect(lift(beatMs)).toBeLessThan(0.02);
    expect(lift(beatMs - 200)).toBeGreaterThan(0.3);
  }
});

describe('a mix', () => {
  // From second 2 to 10. The next song is half a beat apart, so that it can be told from the first.
  const mixing = (ms: number): Look => ({
    phase: 'TRANSITIONING',
    live: deck('one', ms / BEAT_MS),
    next: deck('other', ms / BEAT_MS + 0.5),
    mix: mixFrom(2000, ms),
  });
  const after = (ms: number): Look => ({
    phase: 'DECK_SWAP',
    live: deck('other', ms / BEAT_MS + 0.5),
    next: null,
    mix: null,
  });

  it('goes evenly from the one song to the other', () => {
    const frames = dance(awake(), mixing, 2000, 10_000);
    expect(frames[0]!.movement.mixed).toBeCloseTo(0);
    expect(new Set(frames.map(({ movement }) => movement.mix)).size).toBe(1);
    expect(frames[0]!.movement.mix).not.toBeNull();
    expect(frames.find(({ ms }) => ms === 6000)!.movement.mixed).toBeCloseTo(0.5, 1);
    expect(frames.at(-1)!.movement.mixed).toBeGreaterThan(0.98);
    expect(largestStep(frames.map(({ movement }) => movement.mixed))).toBeLessThan(0.01);
  });

  it('shows the next song as another wave, even on the same beat', () => {
    const together = (ms: number): Look => ({
      ...mixing(ms),
      next: deck('other', ms / BEAT_MS),
    });
    const { live, next } = dance(awake(), together, 2000, 4120).at(-1)!.movement;
    const [one, other] = [live, next].map((wave) => wave!.prepare([0])(0)(0)[0]);
    expect(Math.abs(one! - other!)).toBeGreaterThan(0.4);
  });

  it('shows the song after that as another wave too', () => {
    const dancer = awake();
    dance(dancer, mixing, 2000, 10_000);
    dance(dancer, after, 10_000, 12_000);
    const again = (ms: number): Look => ({
      phase: 'TRANSITIONING',
      live: after(ms).live,
      next: deck('third', ms / BEAT_MS + 0.5),
      mix: mixFrom(12_000, ms),
    });
    // At the very top, on a beat of both, all of the push is in the angle.
    const { live, next } = dance(dancer, again, 12_000, 14_280).at(-1)!.movement;
    const [[a, b], [c, d]] = [topOf(live), topOf(next)];
    // Opposite pushes: half a crest apart.
    expect(a * c + b * d).toBeLessThan(-0.8 * Math.hypot(a, b) * Math.hypot(c, d));
  });

  it('lets the foot go over to the next song too', () => {
    const lifts = new Map(
      dance(awake(), mixing, 2000, 10_000).map(({ ms, movement }) => [ms, movement.lift]),
    );
    // On a beat of the first song, which is between two beats of the next, and the other way round.
    const [onFirst, onNext] = [
      (ms: number) => lifts.get(ms)!,
      (ms: number) => lifts.get(ms - 240)!,
    ];
    expect(onFirst(2500)).toBeLessThan(0.1);
    expect(onNext(2500)).toBeGreaterThan(0.2);
    expect(onFirst(9500)).toBeGreaterThan(0.2);
    expect(onNext(9500)).toBeLessThan(0.1);
  });

  it('leaves the wave of the next song as it was when that takes over', () => {
    const dancer = awake();
    const last = dance(dancer, mixing, 2000, 10_000).at(-1)!.movement;
    const first = dance(dancer, after, 10_000, 10_020)[0]!.movement;
    expect(first).toMatchObject({ next: null, mixed: 0, mix: null });
    const [[out, around], [lastOut, lastAround]] = [topOf(first.live), topOf(last.next)];
    expect(Math.hypot(out - lastOut, around - lastAround)).toBeLessThan(0.2);
    expect(Math.abs(first.lift - last.lift)).toBeLessThan(0.1);
  });
});
