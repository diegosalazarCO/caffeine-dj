import { describe, expect, it } from 'vitest';
import {
  initialState,
  padHomeS,
  step,
  type Command,
  type ConductorState,
  type Happening,
} from './conductor.ts';
import type { Leaving } from './deck.ts';
import { FakeMixer } from './fake-mixer.ts';
import { playedTrack, SOUNDS, steadyTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import type { Preset } from './style.ts';
import type { TrackAnalysis } from './track.ts';

type Script = [atS: number, event: Happening][];
type Of<T extends Command['type']> = Extract<Command, { type: T }>;

interface Options {
  /** The track after the first. Null never arrives. */
  next?: TrackAnalysis | null;
  script?: Script;
  untilS: number;
  maxSoloBars?: number;
  leaving?: Leaving;
  /** Blend, unless a test is about the choice. */
  preset?: Preset;
  seed?: number;
}

/** Plays a set in tenths of a second. The first track starts at 0.2 s, so 120 BPM bars fall on 0.2 + 2n. */
function play(first: TrackAnalysis, { next = null, script = [], untilS, ...options }: Options) {
  const mixer = new FakeMixer();
  let state = initialState({ preset: 'blend', ...options }) as ConductorState;
  const log: { atS: number; command: Command }[] = [];
  const phases: string[] = [];
  const send = (event: Happening) => {
    const [after, commands] = step(state, { ...event, now: mixer.timeS });
    if (after.phase !== state.phase) phases.push(after.phase);
    state = after;
    for (const command of commands) {
      log.push({ atS: mixer.timeS, command });
      if (!['loadNext', 'evictNext', 'release', 'stop'].includes(command.type))
        mixer.run(command as Parameters<FakeMixer['run']>[0]);
    }
  };
  send({ type: 'start' });
  send({ type: 'loaded', deck: 'A', analysis: first });
  if (next) send({ type: 'loaded', deck: 'B', analysis: next });
  const rest = [...script];
  for (let tenth = 1; tenth <= untilS * 10; tenth++) {
    mixer.timeS = tenth / 10;
    while (rest[0] && rest[0][0] <= mixer.timeS) send(rest.shift()![1]);
    send({ type: 'tick' });
    if (state.phase === 'DECK_SWAP') send({ type: 'deckReleased' });
  }
  const all = <T extends Command['type']>(type: T) =>
    log.filter(({ command }) => command.type === type) as { atS: number; command: Of<T> }[];
  return { state, phases, all, mixes: all('mix').map(({ command }) => command.mix) };
}

const at120 = steadyTrack(120);
const mixNext: Happening = { type: 'mixNext' };
const loaded = (analysis: TrackAnalysis): Happening => ({ type: 'loaded', deck: 'B', analysis });

describe('an automatic mix', () => {
  it('runs a whole set of phases by itself', () => {
    const { phases, mixes } = play(at120, { next: steadyTrack(126), untilS: 260 });
    expect(mixes).toHaveLength(1);
    expect(mixes[0]!.plan).toMatchObject({ style: 'blend', beats: 64 });
    expect(mixes[0]!.startS).toBeCloseTo(224.2, 9);
    expect(phases).toEqual([
      'ANALYZING',
      'CRUISING',
      'PHASE_LOCKING',
      'TRANSITIONING',
      'DECK_SWAP',
      'CRUISING',
    ]);
  });

  it('is sent 4 bars before it starts', () => {
    const [sent] = play(at120, { next: at120, untilS: 230 }).all('mix');
    expect(sent!.atS).toBeCloseTo(216.2, 9);
  });

  it('asks for the third track only when the first has left its deck', () => {
    const { all } = play(at120, { next: at120, untilS: 260 });
    expect(all('release')).toEqual([{ atS: 256.2, command: { type: 'release', deck: 'A' } }]);
    expect(all('loadNext').map(({ atS }) => atS)).toEqual([0, 0, 256.2]);
  });

  it('comes after 32 bars alone in the demo', () => {
    const { mixes } = play(at120, { next: at120, untilS: 120, maxSoloBars: 32 });
    expect(mixes[0]!.startS).toBeCloseTo(64.2, 9);
  });

  it('is 8 bars long and a phrase later when the keys clash', () => {
    const inKey = (camelot: string) => steadyTrack(120, { key: { camelot, confidence: 1 } });
    const { mixes } = play(inKey('8A'), { next: inKey('2A'), untilS: 260 });
    expect(mixes[0]!.plan.beats).toBe(32);
    expect(mixes[0]!.startS).toBeCloseTo(240.2, 9);
  });

  it('is of another style when the listener asks for that after the DJ has decided', () => {
    const next = steadyTrack(126, { cues: { dropBar: 16 } });
    const styleOf = (seed: number, script: Script = []) =>
      play(at120, { next, untilS: 250, preset: 'auto', seed, script }).mixes[0]!.plan.style;
    // Decided at 216 s, when a blend would have to be sent, and sent at 232 s.
    const seed = [0, 1, 2, 3, 4, 5, 6, 7].find((seed) => styleOf(seed) === 'sweep')!;
    expect(styleOf(seed, [[225, { type: 'setPreset', preset: 'echo' }]])).toBe('echo');
  });
});

it('decides again when the live song glides out of reach of the next one', () => {
  const bars = 48;
  const all = Array.from({ length: bars }, () => -5);
  const levels = { low: all, mid: all, high: all };
  const at = (bpm: number) => steadyTrack(bpm, { bars, levels });
  for (let seed = 0; seed < 20; seed++) {
    const { state, all } = play(at(120), {
      ...{ next: at(128), untilS: 175, preset: 'auto', seed },
      // Fits while the second song still plays at 120, and not any more when it has to leave.
      script: [[100, { type: 'loaded', deck: 'A', analysis: at(112) }]],
    });
    const second = all('mix')[1]!.command.mix;
    expect(second.plan.beatMatched).toBe(false);
    if (!('live' in state)) throw new Error('nothing plays');
    // It plays to its last bar, and is not cut where the mix would have been.
    expect(second.startS).toBeGreaterThan(155);
  }
});

describe('where every style would sink at the usual line', () => {
  /** An outro from some bar on, and a hole in the music. The keys clash, so every style takes 8 bars. */
  const startBarOf = (outroBar: number, [from, to]: readonly [number, number], preset: Preset) => {
    const bars = 128;
    const loudness = (isQuiet: (bar: number) => boolean) => {
      const all = Array.from({ length: bars }, (_, bar) => (isQuiet(bar) ? -30 : -5));
      return { low: all, mid: all, high: all };
    };
    const inKey = (camelot: string) => ({ bars, key: { camelot, confidence: 1 } });
    const live = steadyTrack(120, {
      ...inKey('8A'),
      cues: { outroBar },
      levels: loudness((bar) => bar >= from && bar < to),
    });
    const next = steadyTrack(120, { ...inKey('2A'), levels: loudness(() => false) });
    return (play(live, { next, untilS: 200, preset }).mixes[0]!.startS - 0.2) / 2;
  };

  it('begins 4 bars earlier, or else 4 bars later', () => {
    expect(startBarOf(96, [0, 0], 'auto')).toBeCloseTo(88, 9);
    expect(startBarOf(96, [88, 90], 'auto')).toBeCloseTo(84, 9);
    expect(startBarOf(96, [84, 90], 'auto')).toBeCloseTo(92, 9);
  });

  it('stays there with a style that the listener chose', () => {
    for (const hole of [
      [88, 90],
      [84, 90],
    ] as const)
      expect(startBarOf(96, hole, 'blend')).toBeCloseTo(88, 9);
  });

  it('leaves the live song a phrase alone', () => {
    expect(startBarOf(16, [8, 12], 'auto')).toBeCloseTo(12, 9);
  });
});

describe('a song that cannot overlap the next one', () => {
  const at100 = steadyTrack(100);
  const cooling = steadyTrack(120, { cues: { mixOutBar: 61 } });

  it('plays to its last bar', () => {
    const { mixes } = play(cooling, { next: at100, untilS: 270 });
    expect(mixes[0]).toMatchObject({ plan: { style: 'brakeCut' } });
    expect(mixes[0]!.startS).toBeCloseTo(254.2, 9);
  });

  it('leaves where it has cooled down, if the listener prefers that', () => {
    const { mixes } = play(cooling, { next: at100, untilS: 270, leaving: 'cooldown' });
    expect(mixes[0]).toMatchObject({ plan: { style: 'brakeCut' } });
    expect(mixes[0]!.startS).toBeCloseTo(122.2, 9);
  });

  it('has the band over its last four bars, or over the four before it has cooled down', () => {
    const [live, next] = [
      { ...cooling, sound: SOUNDS.rock },
      { ...at100, sound: SOUNDS.jazz },
    ];
    const options = { next, untilS: 290, preset: 'auto' } as const;
    const atItsEnd = play(live, options);
    expect(atItsEnd.mixes[0]!.plan.style).toBe('bridge');
    expect(atItsEnd.mixes[0]!.startS).toBeCloseTo(248.2, 9);
    expect(atItsEnd.phases.slice(-3)).toEqual(['TRANSITIONING', 'DECK_SWAP', 'CRUISING']);
    const cooled = play(live, { ...options, leaving: 'cooldown' });
    expect(cooled.mixes[0]!.startS).toBeCloseTo(114.2, 9);
  });

  it('ends a Build where the song goes silent, because the band then changes the tempo', () => {
    const live = steadyTrack(100, { sound: SOUNDS.rock });
    const next = steadyTrack(80, { sound: SOUNDS.jazz });
    // The next song arrives so late that the first one already loops, so the mix begins at once.
    const script: Script = [
      [294, { type: 'buildDown' }],
      [295.5, loaded(next)],
    ];
    const { mixes, all, phases } = play(live, { untilS: 320, preset: 'auto', script });
    expect(phases).toContain('HOLD_LOOP');
    const { plan, beatTimesS } = mixes[0]!;
    expect(plan.style).toBe('bridge');
    const goneS = beatTimesS[plan.drums!.aloneBeats[0]]!;
    expect(all('startBuild')[0]!.command.build.endS).toBeGreaterThan(goneS + 0.1);
    expect(all('endBuild').at(-1)!.command.atS).toBeCloseTo(goneS, 9);
  });

  it('gets no band when the listener chose another style', () => {
    const live = { ...cooling, sound: SOUNDS.rock };
    const next = { ...at100, sound: SOUNDS.jazz };
    expect(play(live, { next, untilS: 290, preset: 'sweep' }).mixes[0]!.plan.style).toBe(
      'brakeCut',
    );
  });

  it('gets no band if the two overlap after all, and mixes at the usual moment', () => {
    const live = { ...cooling, sound: SOUNDS.rock };
    const next = steadyTrack(126, { sound: SOUNDS.rock });
    for (let seed = 0; seed < 12; seed++) {
      const options = { untilS: 270, leaving: 'cooldown', preset: 'auto', seed } as const;
      const [mix] = play(live, { next, ...options }).mixes;
      expect(mix).toEqual(play(cooling, { next: steadyTrack(126), ...options }).mixes[0]);
      expect(mix!.plan.beatMatched).toBe(true);
    }
  });

  it('often has the band before a song of another genre, though the two would fit together', () => {
    const live = steadyTrack(120, { sound: SOUNDS.rock });
    const next = steadyTrack(126, { sound: SOUNDS.house });
    let bridges = 0;
    for (let seed = 0; seed < 24; seed++) {
      const [mix] = play(live, { next, untilS: 290, preset: 'auto', seed }).mixes;
      const isBridge = mix!.plan.style === 'bridge';
      if (isBridge) bridges++;
      // At its end and not where a mix would have begun, because nothing plays over it for long.
      if (isBridge) expect(mix!.startS).toBeCloseTo(248.2, 9);
      else expect(mix!.startS).toBeLessThan(241);
      const script: Script = [[40, mixNext]];
      const asked = play(live, { next, untilS: 100, preset: 'auto', seed, script }).mixes[0]!;
      expect(asked.plan.style === 'bridge').toBe(isBridge);
      expect(asked.startS).toBeCloseTo(48.2, 9);
    }
    expect(bridges).toBeGreaterThan(3);
    expect(bridges).toBeLessThan(18);
  });

  it('follows a change of mind while it plays on', () => {
    const script: Script = [[200, { type: 'setLeaving', leaving: 'cooldown' }]];
    const { mixes } = play(cooling, { next: at100, untilS: 270, script });
    expect(mixes[0]!.startS).toBeCloseTo(208.2, 9);
  });

  it('is faded out just before its end when one of them has no clear beat', () => {
    const { mixes } = play(at120, { next: steadyTrack(120, { confidence: 0.2 }), untilS: 270 });
    expect(mixes[0]).toMatchObject({ plan: { style: 'safeFade' } });
    expect(mixes[0]!.startS).toBeCloseTo(252.2, 9);
  });

  it('still leaves early in the demo and when the listener asks', () => {
    const demo = play(at120, { next: at100, untilS: 100, maxSoloBars: 32 });
    expect(demo.mixes[0]!.startS).toBeCloseTo(64.2, 9);
    const asked = play(at120, { next: at100, untilS: 60, script: [[20, mixNext]] });
    expect(asked.mixes[0]!.startS).toBeCloseTo(24.2, 9);
  });

  it('is replaced by a mix when the next song changes to one that fits', () => {
    const script: Script = [
      [230, { type: 'queueChanged' }],
      [231, loaded(at120)],
    ];
    const { mixes } = play(at120, { next: at100, untilS: 270, script });
    expect(mixes[0]).toMatchObject({ plan: { style: 'blend', beatMatched: true } });
    expect(mixes[0]!.startS).toBeCloseTo(232.2, 9);
  });
});

describe('Mix Next', () => {
  it('starts 8 bars on the next 4-bar line', () => {
    const { mixes } = play(at120, { next: at120, untilS: 60, script: [[20, mixNext]] });
    expect(mixes[0]!.plan.beats).toBe(32);
    expect(mixes[0]!.startS).toBeCloseTo(24.2, 9);
  });

  it('counts once, however often it is tapped', () => {
    const taps: Script = Array.from({ length: 10 }, (_, i) => [20 + i / 5, mixNext]);
    const { mixes } = play(at120, {
      next: at120,
      untilS: 100,
      script: [...taps, [30, mixNext]],
    });
    expect(mixes).toHaveLength(1);
  });

  it('leaves half a second of lead time', () => {
    const startOf = (tapS: number) =>
      play(at120, { next: at120, untilS: 40, script: [[tapS, mixNext]] }).mixes[0]!.startS;
    expect(startOf(23.7)).toBeCloseTo(24.2, 9);
    expect(startOf(23.8)).toBeCloseTo(32.2, 9);
  });

  it('is remembered while the next track loads', () => {
    const { mixes } = play(at120, {
      untilS: 60,
      script: [
        [20, mixNext],
        [33, loaded(at120)],
      ],
    });
    expect(mixes[0]!.startS).toBeCloseTo(40.2, 9);
  });

  it('works on every tenth of a second of two phrases', () => {
    for (let tenth = 40; tenth < 200; tenth++) {
      const tapS = tenth / 10;
      const { mixes } = play(at120, { next: at120, untilS: 40, script: [[tapS, mixNext]] });
      expect(mixes).toHaveLength(1);
      const bar = (mixes[0]!.startS - 0.2) / 2;
      expect(bar).toBeCloseTo(4 * Math.ceil((tapS + 0.5 - 0.2) / 8 - 1e-6), 9);
    }
  });
});

describe('a late next track', () => {
  it('loops the last phrase, then waits in silence, then ends the set', () => {
    const { state, all, phases } = play(steadyTrack(120, { bars: 40 }), { untilS: 2000 });
    expect(state).toMatchObject({ phase: 'IDLE', reason: 'starved' });
    expect(phases).toEqual(['ANALYZING', 'CRUISING', 'HOLD_LOOP', 'ANALYZING', 'IDLE']);
    const [loop] = all('loop');
    // The last line that leaves room for a short mix is bar 32.
    expect(loop!.atS).toBeCloseTo(62.2, 9);
    expect(loop!.command).toMatchObject({ fromSourceS: 48, toSourceS: 64 });
    // It first jumps back at 64.2 s, and then repeats 64 bars.
    const stoppedS = all('stop')[0]!.atS;
    expect(stoppedS).toBeCloseTo(64.2 + 128, 9);
    expect(all('evictNext')[0]!.atS).toBeCloseTo(stoppedS + 1800, 9);
  });

  it('is mixed in from the loop, 8 bars long, on a 4-bar line', () => {
    const { mixes, all } = play(steadyTrack(120, { bars: 40 }), {
      untilS: 96,
      script: [[68, loaded(at120)]],
    });
    expect(mixes[0]!.plan.beats).toBe(32);
    // The loop came round at 64.2 s, so its middle is at 72.2 s.
    expect(mixes[0]!.startS).toBeCloseTo(72.2, 9);
    expect(all('endLoop')).toHaveLength(1);
  });

  it('does not make the demo loop while the song still has music', () => {
    const { mixes, all } = play(at120, {
      untilS: 120,
      maxSoloBars: 32,
      script: [[81, loaded(at120)]],
    });
    expect(all('loop')).toEqual([]);
    expect(mixes[0]!.startS).toBeCloseTo(88.2, 9);
  });

  it('is replaced by the following one when its file is broken', () => {
    const { all } = play(at120, { untilS: 10, script: [[5, { type: 'loadFailed' }]] });
    expect(all('loadNext').map(({ atS }) => atS)).toEqual([0, 0, 5]);
  });

  it('gives way to a tapped track, whose deck is freed first', () => {
    const { all, state } = play(at120, {
      next: at120,
      untilS: 10,
      script: [[5, { type: 'queueChanged' }]],
    });
    expect(all('evictNext')).toHaveLength(1);
    expect(state).toMatchObject({ phase: 'CRUISING', next: { status: 'loading' } });
  });
});

it('gives up after three broken files at the start', () => {
  let state: ConductorState = initialState();
  const commands: Command[][] = [];
  for (const type of ['start', 'loadFailed', 'loadFailed', 'loadFailed'] as const) {
    const [after, sent] = step(state, { type, now: 0 });
    state = after;
    commands.push([...sent]);
  }
  expect(state).toMatchObject({ phase: 'IDLE', reason: 'error' });
  expect(commands.map((sent) => sent.length)).toEqual([1, 1, 1, 0]);
});

it('recovers from a page that was frozen past the end of the music', () => {
  const first = step(initialState(), { type: 'start', now: 0 })[0];
  const [cruising] = step(first, { type: 'loaded', deck: 'A', analysis: at120, now: 0 });
  const [ready] = step(cruising, { type: 'loaded', deck: 'B', analysis: at120, now: 1 });
  const [, late] = step(ready, { type: 'tick', now: 300 });
  expect(late[0]).toMatchObject({ type: 'mix', mix: { plan: { style: 'dropCut' } } });
  const [, empty] = step(cruising, { type: 'tick', now: 300 });
  expect(empty[0]).toMatchObject({ type: 'loop', segment: { atS: 300.2, sourceS: 240 } });
});

describe('the tempo after a mix', () => {
  const { mixes, all } = play(at120, {
    next: steadyTrack(126),
    untilS: 120,
    script: [[20, mixNext]],
  });
  const changes = all('changeTempo').map(({ command }) => command.segment);

  it('holds for 4 bars, then goes home by half a percent per bar', () => {
    const rates = [mixes[0]!.incoming.segments.at(-1)!.rate, ...changes.map(({ rate }) => rate)];
    expect(changes[0]!.atS).toBeCloseTo(mixes[0]!.endS + 8, 9);
    for (const [i, rate] of rates.slice(1).entries())
      expect(rate / rates[i]! - 1).toBeLessThanOrEqual(0.005 + 1e-9);
    expect(rates.at(-1)).toBe(1);
    expect(changes).toHaveLength(10);
  });

  it('changes on downbeats, without moving the playhead', () => {
    for (const { sourceS } of changes)
      expect((sourceS * 126) / 240).toBeCloseTo(Math.round((sourceS * 126) / 240), 6);
  });
});

describe('Build', () => {
  const down: Happening = { type: 'buildDown' };
  const up: Happening = { type: 'buildUp' };

  it('tightens the roll from the next beat on, and lets go by itself after 16 beats', () => {
    const { all } = play(at120, { next: at120, untilS: 40, script: [[20, down]] });
    const { build } = all('startBuild')[0]!.command;
    expect(build.startS).toBeCloseTo(20.2, 9);
    expect(build.endS).toBeCloseTo(28.2, 9);
    expect(build.beatTimesS[16]).toBeCloseTo(28.2, 9);
    expect(build.lanes.roll!.map(([beat, length]) => [beat, length])).toEqual([
      [0, 1],
      [4, 1 / 2],
      [8, 1 / 4],
      [12, 1 / 8],
    ]);
    expect(build.lanes.hpf).toEqual([
      [0, 20, 'step'],
      [16, 800, 'exponential'],
    ]);
    expect(all('endBuild')).toEqual([]);
  });

  it('waits for a downbeat when it starts in the middle of a bar', () => {
    const { all } = play(at120, { untilS: 40, script: [[20.4, down]] });
    const { startS, endS } = all('startBuild')[0]!.command.build;
    expect(startS).toBeCloseTo(20.7, 9);
    expect(endS).toBeCloseTo(30.2, 9);
  });

  it('returns to the same track on the next downbeat', () => {
    const { all, mixes } = play(at120, {
      next: at120,
      untilS: 40,
      script: [
        [20, down],
        [23, up],
      ],
    });
    expect(all('endBuild')[0]!.command.atS).toBeCloseTo(24.2, 9);
    expect(mixes).toEqual([]);
  });

  it('still rolls up to the downbeat after a quick tap', () => {
    const { all } = play(at120, {
      untilS: 40,
      script: [
        [20.1, down],
        [20.1, up],
      ],
    });
    expect(all('startBuild')[0]!.command.build.startS).toBeCloseTo(20.2, 9);
    expect(all('endBuild')[0]!.command.atS).toBeCloseTo(22.2, 9);
  });

  it('never lasts longer because it is let go just before its end', () => {
    // Bars fall on 1.14 + 2n, so the roll ends at 29.14 and the hand lets go 0.04 s before.
    const { all } = play(steadyTrack(120, { firstDownbeatS: 0.94 }), {
      untilS: 30,
      script: [
        [21, down],
        [29.1, up],
      ],
    });
    expect(all('startBuild')[0]!.command.build.endS).toBeCloseTo(29.14, 9);
    expect(all('endBuild')).toEqual([]);
  });

  it('drops into the next track when Mix Next was tapped before letting go', () => {
    const { all, mixes } = play(at120, {
      next: steadyTrack(100),
      untilS: 40,
      script: [
        [20, down],
        [22, mixNext],
        [25, up],
      ],
    });
    expect(mixes[0]!.plan.style).toBe('dropCut');
    expect(mixes[0]!.startS).toBeCloseTo(26.2, 9);
    expect(all('endBuild')[0]!.command.atS).toBe(mixes[0]!.startS);
  });

  it('takes a bar more when the downbeat is too close for a deck to start', () => {
    const { mixes } = play(at120, {
      next: at120,
      untilS: 40,
      script: [
        [20, down],
        [22, mixNext],
        [26.1, up],
      ],
    });
    expect(mixes[0]!.startS).toBeCloseTo(28.2, 9);
  });

  it('drops by itself where a forgotten Build ends', () => {
    const { mixes } = play(at120, {
      next: at120,
      untilS: 40,
      script: [
        [20, down],
        [22, mixNext],
      ],
    });
    expect(mixes).toHaveLength(1);
    expect(mixes[0]!.plan.style).toBe('dropCut');
    expect(mixes[0]!.startS).toBeCloseTo(28.2, 9);
  });

  it('ends with a mix it overlaps', () => {
    const { mixes, all } = play(at120, {
      next: steadyTrack(100),
      untilS: 270,
      script: [[252, down]],
    });
    expect(mixes[0]!.plan.style).toBe('brakeCut');
    expect(all('startBuild')[0]!.command.build.endS).toBe(mixes[0]!.endS);
  });

  it('counts in the next track when it is pressed just before a cut', () => {
    const { mixes, all } = play(at120, {
      next: steadyTrack(100, { beatsPerBar: 3, feel: 'triplet' }),
      untilS: 270,
      script: [[255.8, down]],
    });
    const { startS, endS, beatTimesS, lanes } = all('startBuild')[0]!.command.build;
    expect(startS).toBeCloseTo(mixes[0]!.endS, 9);
    expect(beatTimesS[1]! - startS).toBeCloseTo(0.6, 9);
    // The first downbeat of a waltz after 16 beats is beat 18.
    expect(endS - startS).toBeCloseTo(18 * 0.6, 9);
    expect(lanes.roll![1]![1]).toBe(1 / 3);
  });

  it('ends on a downbeat of the loop it goes round with', () => {
    const live = playedTrack(120, seededRandom(6), { bars: 40 });
    const { all } = play(live, { untilS: 96, script: [[76, down]] });
    const { fromSourceS, toSourceS, segment } = all('loop')[0]!.command;
    const { startS, endS } = all('startBuild')[0]!.command.build;
    const lapS = toSourceS - fromSourceS;
    const place = (atS: number) => (segment.sourceS + atS - segment.atS - fromSourceS) % lapS;
    // The loop jumps back while it lasts.
    expect(place(endS)).toBeLessThan(place(startS));
    const downbeats = live.grid.beatsS!.filter((_, beat) => beat % 4 === 0);
    const off = downbeats.map((beatS) => Math.abs(beatS - fromSourceS - place(endS)));
    expect(Math.min(...off)).toBeLessThan(1e-6);
  });

  it('ends where a hold loop first jumps back', () => {
    const { all } = play(steadyTrack(120, { bars: 40 }), { untilS: 76, script: [[61, down]] });
    expect(all('startBuild')[0]!.command.build.endS).toBeCloseTo(70.2, 9);
    expect(all('endBuild')[0]!.command.atS).toBeCloseTo(64.2, 9);
  });

  it('is cut short when a mix is sent that ends before it', () => {
    const { mixes, all } = play(steadyTrack(120, { bars: 10 }), {
      untilS: 30,
      script: [
        [12.5, down],
        [13, loaded(steadyTrack(100))],
        [21, down],
      ],
    });
    expect(mixes[0]!.endS).toBeCloseTo(20.2, 9);
    expect(all('endBuild')[0]!.command.atS).toBe(mixes[0]!.endS);
    expect(all('startBuild')).toHaveLength(2);
  });

  it('ends with the set', () => {
    const { all } = play(steadyTrack(120, { bars: 40 }), { untilS: 206, script: [[191, down]] });
    const stoppedS = all('stop')[0]!.atS;
    expect(stoppedS).toBeGreaterThan(191);
    expect(all('endBuild')[0]!.command.atS).toBeCloseTo(stoppedS + 0.05, 9);
  });

  it('holds the tempo still, so that the roll and the music stay together', () => {
    const { all } = play(at120, {
      next: steadyTrack(126),
      untilS: 70,
      script: [
        [20, mixNext],
        [50, down],
      ],
    });
    const { startS, endS } = all('startBuild')[0]!.command.build;
    const during = all('changeTempo').filter(({ atS }) => atS > startS && atS < endS);
    expect(during).toEqual([]);
  });

  it('rolls in thirds under a triplet feel', () => {
    const { all } = play(steadyTrack(77, { feel: 'triplet' }), { untilS: 20, script: [[8, down]] });
    const { roll } = all('startBuild')[0]!.command.build.lanes;
    expect(roll!.map(([, length]) => length)).toEqual([1, 1 / 3, 1 / 6, 1 / 6]);
  });

  it('follows a drummer beat by beat', () => {
    const live = playedTrack(118, seededRandom(5));
    const { all } = play(live, { untilS: 40, script: [[20, down]] });
    const { beatTimesS } = all('startBuild')[0]!.command.build;
    const beats = live.grid.beatsS!.map((beatS) => beatS + 0.2);
    const first = beats.findIndex((beatS) => beatS >= 20.05);
    for (const [beat, beatS] of beatTimesS.entries())
      expect(beatS).toBeCloseTo(beats[first + beat]!, 9);
  });
});

describe('letting go of the pad', () => {
  const landing = (nowS: number) => {
    const { state } = play(at120, { untilS: 20 });
    return padHomeS(state, nowS);
  };

  it('lands on the first quarter beat at least 100 ms away', () => {
    expect(landing(20.1)).toBeCloseTo(20.2, 9);
    expect(landing(20.11)).toBeCloseTo(20.325, 9);
    for (let nowS = 20; nowS < 22; nowS += 0.013) {
      const quarter = (landing(nowS) - 0.2) / 0.125;
      expect(quarter).toBeCloseTo(Math.round(quarter), 6);
      expect(landing(nowS) - nowS).toBeGreaterThanOrEqual(0.1 - 1e-6);
      expect(landing(nowS) - nowS).toBeLessThanOrEqual(0.1 + 0.125 + 1e-6);
    }
  });

  it('does not wait for a beat when nothing plays', () => {
    expect(padHomeS(initialState(), 3)).toBe(3.1);
  });
});

describe('the DJ on its own', () => {
  const alike = { bars: 64, cues: { dropBar: 16 } };
  const set = (seed: number, tracks: readonly TrackAnalysis[]) => {
    const [first, ...later] = tracks;
    const mixer = new FakeMixer();
    let state = initialState({ seed, maxSoloBars: 16 }) as ConductorState;
    const styles: string[] = [];
    const send = (event: Happening) => {
      const [after, commands] = step(state, { ...event, now: mixer.timeS });
      state = after;
      for (const command of commands)
        if (command.type === 'mix') styles.push(command.mix.plan.style);
      for (const command of commands)
        if (command.type === 'loadNext' && 'live' in state && later.length)
          send({
            type: 'loaded',
            deck: state.live.id === 'A' ? 'B' : 'A',
            analysis: later.shift()!,
          });
    };
    send({ type: 'start' });
    send({ type: 'loaded', deck: 'A', analysis: first! });
    for (; mixer.timeS < 60 * tracks.length; mixer.timeS += 0.1) {
      send({ type: 'tick' });
      if (state.phase === 'DECK_SWAP') send({ type: 'deckReleased' });
    }
    return styles;
  };
  const many = (track: TrackAnalysis) => Array.from({ length: 13 }, () => track);

  it('plays every style in a night, and none twice in a row', () => {
    const heard = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const styles = set(seed, many(steadyTrack(120, alike)));
      expect(styles.length).toBeGreaterThan(8);
      for (const [i, style] of styles.entries()) expect(style).not.toBe(styles[i - 1]);
      for (const style of styles) heard.add(style);
    }
    expect([...heard].toSorted()).toEqual(['blend', 'echo', 'glitch', 'relay', 'sweep']);
  });

  it('changes its way out of songs that do not fit, too', () => {
    const cuts = set(
      1,
      [120, 100, 120, 100, 120].map((bpm) => steadyTrack(bpm, alike)),
    );
    expect(cuts).toHaveLength(4);
    expect(new Set(cuts)).toEqual(new Set(['brakeCut', 'echoCut']));
    for (const [i, style] of cuts.entries()) expect(style).not.toBe(cuts[i - 1]);

    const fades = set(1, many(steadyTrack(120, { ...alike, confidence: 0 })));
    expect(new Set(fades)).toEqual(new Set(['safeFade', 'echoFade', 'sinkFade']));
    for (const [i, style] of fades.entries()) expect(style).not.toBe(fades[i - 1]);
  });

  it('plays the same set again from the same seed, and another one from another', () => {
    const tracks = many(steadyTrack(120, alike));
    expect(set(3, tracks)).toEqual(set(3, tracks));
    expect(set(3, tracks)).not.toEqual(set(4, tracks));
  });
});

describe('touches', () => {
  const song = (liftBars: number[], options = {}) =>
    steadyTrack(120, { cues: { liftBars }, ...options });
  const touchesIn = (first: TrackAnalysis, options: Partial<Options> = {}) =>
    play(first, { preset: 'auto', untilS: 250, ...options })
      .all('touch')
      .map(({ atS, command }) => ({ atS, ...command, endS: command.beatTimesS.at(-1)! }));

  it('lets go exactly on the lift, and is sent ahead', () => {
    const touches = touchesIn(song([24, 60]));
    expect(touches.map(({ endS }) => endS)).toEqual([48.2, 120.2].map((s) => expect.closeTo(s, 9)));
    for (const { atS, touch, beatTimesS } of touches) {
      expect(beatTimesS).toHaveLength(touch.beats + 1);
      expect(beatTimesS[0]! - atS).toBeGreaterThan(0.05);
      expect(beatTimesS[0]! - atS).toBeLessThanOrEqual(2.1);
    }
    expect(touches[0]!.touch.style).not.toBe(touches[1]!.touch.style);
    // Three quarters of a beat.
    expect(touches[0]!.echoS).toBeCloseTo(0.375, 9);
  });

  it('leaves a song alone when it comes in, when it goes out, and for 16 bars after a touch', () => {
    // 128 bars. A long mix starts on bar 112.
    const ends = touchesIn(song([4, 8, 16, 23, 24, 104, 108])).map(({ endS }) => endS);
    expect(ends).toEqual([8, 24, 104].map((bar) => expect.closeTo(0.2 + 2 * bar, 9)));
  });

  it.each([
    ['another style was chosen', song([24]), { preset: 'blend' as const }],
    ['no beat can be trusted', song([24], { confidence: 0.4 }), {}],
    ['nobody knows where the song lifts', steadyTrack(120), {}],
    ['Build is held', song([24]), { script: [[42, { type: 'buildDown' }]] as Script }],
  ])('does nothing when %s', (_, first, options) => {
    expect(touchesIn(first, options)).toEqual([]);
  });

  it('never makes Mix Next wait', () => {
    let touches = 0;
    for (let seed = 0; seed < 3; seed++)
      for (let tenth = 400; tenth < 560; tenth += 7) {
        const tapS = tenth / 10;
        const { all, mixes } = play(song([24]), {
          ...{ preset: 'auto', seed, next: steadyTrack(120), untilS: 66 },
          script: [[tapS, mixNext]],
        });
        touches += all('touch').length;
        // As if there were no touches: the first line of 4 bars at least half a second away.
        const line = Math.ceil((tapS + 0.5 - 0.2) / 8 - 1e-6);
        expect(mixes[0]!.startS).toBeCloseTo(0.2 + 8 * line, 6);
      }
    expect(touches).toBeGreaterThan(5);
  });

  it('holds the tempo still, and lets it go home before and after', () => {
    let [before, after] = [0, 0];
    const next = steadyTrack(120, { cues: { dropBar: 8, liftBars: [20] } });
    for (let seed = 0; seed < 8; seed++) {
      const { all } = play(steadyTrack(128), {
        ...{ preset: 'auto', seed, next, untilS: 80 },
        script: [[10, mixNext]],
      });
      const [touch] = all('touch');
      const [startS, endS] = [0, -1].map((beat) => touch!.command.beatTimesS.at(beat)!);
      for (const { command } of all('changeTempo')) {
        const { atS } = command.segment;
        if (atS <= startS! + 1e-9) before++;
        else if (atS >= endS! - 1e-9) after++;
        else throw new Error(`The tempo moves during a ${touch!.command.touch.style}`);
      }
    }
    expect(before).toBeGreaterThan(0);
    expect(after).toBeGreaterThan(0);
  });

  it('does something else in the next song', () => {
    for (let seed = 0; seed < 12; seed++) {
      const touches = play(song([24]), {
        ...{ preset: 'auto', seed, next: song([40]), untilS: 160 },
        script: [[60, mixNext]],
      }).all('touch');
      expect(touches.map(({ command }) => command.deck)).toEqual(['A', 'B']);
      const [first, second] = touches.map(({ command }) => command.touch.style);
      expect(second).not.toBe(first);
    }
  });
});
