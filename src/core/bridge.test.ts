import { describe, expect, it } from 'vitest';
import { aloneBeatsS, barsWith, bridge, turnsOf, type BridgeEnd } from './bridge.ts';
import { turnsOfSlots } from './bridge/balance.ts';
import { C_MAJOR, endOf, pairOf, PAIRS } from './bridge/fake-ends.ts';
import { BASSES, INSTRUMENTS, type Instrument } from './dsp/kit.ts';
import { GENRES } from './genre.ts';
import { fiveOf } from './harmony.ts';
import type { Tonic } from './key.ts';
import { LEVELS } from './levels.ts';
import { hzToMidi, pitchClass } from './lib/pitch.ts';
import { seededRandom } from './lib/random.ts';
import { instrumentsOf, KICKS, PADS } from './pads.ts';
import {
  KILL_DB,
  laneAt,
  NEUTRAL,
  ROUTINES,
  valueAtBeat,
  type Column,
  type Hit,
  type LitPad,
  type Plan,
  type Routine,
} from './plan.ts';
import { routineWeights } from './routine.ts';

const HABITS = { seed: 0, routines: [] };
const hitsOf = ({ drums }: Plan) => drums!.hits;
const isBass = ({ drum }: Hit) => (BASSES as readonly string[]).includes(drum);
/** What marks a line and rings over it, unlike a pad. */
const isCymbal = ({ drum }: Hit) => drum === 'crash' || drum === 'swell';

/** Every genre into every other, in any tempo and any key, and with every routine that fits. */
const BRIDGES = PAIRS.flatMap(([from, to]) =>
  Array.from({ length: 6 }, (_, i) => {
    const [live, next] = pairOf(from, to, i);
    const weights = routineWeights(live, next);
    const fitting = ROUTINES.filter((routine) => weights[routine] > 0);
    return fitting.map((routine) => ({
      name: `${from} at ${Math.round(live.bpm)} to ${to} at ${Math.round(next.bpm)}, ${routine}, seed ${i}`,
      ...{ live, next, routine },
      plan: bridge(live, next, { seed: i, routines: [] }, routine),
      ...partsOf(live, next),
    }));
  }).flat(),
);
type Each = (typeof BRIDGES)[number];

function partsOf(live: BridgeEnd, next: BridgeEnd) {
  const [alone, turn, under, end] = turnsOf(live.bars, next.bars);
  return { alone, turn, under, end };
}

/** When each beat comes, as `transition.ts` works it out. */
function clockOf({ live, next, routine, alone, turn, under, end }: Each) {
  const lengths = [
    ...Array<number>(alone).fill(60 / live.bpm),
    ...aloneBeatsS(
      [live.bpm, next.bpm],
      [turn - alone, under - turn],
      routine === 'hinge' ? live.bars : 0,
    ),
    ...Array<number>(end - under).fill(60 / next.bpm),
  ];
  const starts = [0];
  for (const beatS of lengths) starts.push(starts.at(-1)! + beatS);
  return (beat: number) => {
    const whole = Math.min(lengths.length - 1, Math.floor(beat + 1e-9));
    return starts[whole]! + (beat - whole) * lengths[whole]!;
  };
}

/** Runs a check on all of them, and says in which it failed. */
const inEach = (check: (each: Each) => void) => {
  for (const each of BRIDGES)
    try {
      check(each);
    } catch (error) {
      throw new Error(each.name, { cause: error });
    }
};

describe('the two songs', () => {
  it('are never heard together', () => {
    inEach(({ plan, alone, under, end }) => {
      expect(plan.beats).toBe(end);
      expect(plan.drums!.aloneBeats).toEqual([alone, under]);
      const beats = Array.from({ length: end * 4 }, (_, i) => i / 4);
      const isHeard = (role: 'outgoing' | 'incoming') => (beat: number) =>
        laneAt(plan, role, 'fader', beat) > 0;
      expect(beats.filter(isHeard('outgoing'))).toEqual(beats.filter((beat) => beat < alone));
      expect(beats.filter(isHeard('incoming'))).toEqual(beats.filter((beat) => beat >= under));
      expect(laneAt(plan, 'incoming', 'fader', end)).toBe(1);
    });
  });

  it('leave the bass to the band while it has one', () => {
    inEach(({ plan, routine, alone, under, end }) => {
      const opens = routine === 'hush' ? under : end - 1 / 4;
      expect(laneAt(plan, 'incoming', 'low', opens)).toBe(KILL_DB);
      expect(laneAt(plan, 'incoming', 'low', opens + 1 / 4)).toBe(0);
      const basses = hitsOf(plan).filter((hit) => isBass(hit) && hit.beat >= under);
      if (routine === 'hush') expect(basses).toEqual([]);
      // And the band has none over the live song, which still has its own.
      for (let beat = 0; beat < alone; beat++)
        expect(valueAtBeat(plan.drums!.lanes.hpf!, beat, NEUTRAL.hpf)).toBeGreaterThan(149);
    });
  });

  const seeds = Array.from({ length: 40 }, (_, seed) => seed);
  const leaving = (routine: Routine, bpm: number, facts: Partial<BridgeEnd> = {}) =>
    seeds.map((seed) => {
      const [live, next] = [endOf('rock', bpm, facts), endOf('house', 124)];
      return bridge(live, next, { seed, routines: [] }, routine).outgoing;
    });

  it('throws the last beat of the live one into an echo, but not its bass', () => {
    const thrown = leaving('talk', 124)[0]!;
    expect(thrown).not.toHaveProperty('lowEcho');
    for (const lane of ['midEcho', 'highEcho'] as const) {
      const at = (beat: number) => valueAtBeat(thrown[lane]!, beat, 0);
      expect([14.9, 15, 15.9, 16].map(at)).toEqual([0, 0.9, 0.9, 0]);
    }
    expect([14.9, 15].map((beat) => valueAtBeat(thrown.echoFb!, beat, 0))).toEqual([0, 0.5]);
    // It has rung out after 6 beats, or half way to the turn.
    const heard = (bpm: number, beat: number) =>
      valueAtBeat(leaving('talk', bpm)[0]!.echoOut!, beat, 1);
    expect([16, 19, 22].map((beat) => heard(124, beat))).toEqual([1, 0.5, 0]);
    expect([8, 10, 12].map((beat) => heard(90, beat))).toEqual([1, 0.5, 0]);
  });

  it('catches the live one in a roll that gets shorter', () => {
    const rollAt = (bpm: number, beats: readonly number[], facts: Partial<BridgeEnd> = {}) => {
      const { roll } = leaving('chop', bpm, facts).find(({ roll }) => roll)!;
      return beats.map((beat) => valueAtBeat(roll!, beat, 0));
    };
    expect(rollAt(124, [11, 12, 14, 15, 16])).toEqual([0, 1, 0.5, 0.25, 0]);
    expect(rollAt(90, [5, 6, 7, 7.5, 8])).toEqual([0, 1, 0.5, 0.25, 0]);
    expect(rollAt(124, [12, 14, 15], { isTriplet: true })).toEqual([
      ...[1, 1 / 3, 1 / 6].map((beats) => expect.closeTo(beats, 9)),
    ]);
  });

  it('lets the next one come in thin where the routine teases', () => {
    const hpfAt = (routine: Routine) => {
      const plan = bridge(endOf('rock', 124), endOf('house', 124), HABITS, routine);
      return [48, 56, 64].map((beat) => Math.round(laneAt(plan, 'incoming', 'hpf', beat)));
    };
    for (const routine of ['swap', 'climb', 'chop'] as const)
      expect(hpfAt(routine)).toEqual([400, 20, 20]);
    for (const routine of ['talk', 'circle', 'hinge', 'hush'] as const)
      expect(hpfAt(routine)).toEqual([20, 20, 20]);
  });
});

it('lets the band slip in under the live song, and leave under the next one', () => {
  const { fader, hpf } = bridge(endOf('rock', 124), endOf('house', 124), HABITS).drums!.lanes;
  const levels = [0, 8, 15, 16, 48, 64].map((beat) => valueAtBeat(fader!, beat, 1));
  expect(levels).toEqual([0.8, 1, 1, 0.92, 0.92, 0.7]);
  // Thin at first, and it has all its bass from the moment it is alone.
  expect([0, 16].map((beat) => valueAtBeat(hpf!, beat, NEUTRAL.hpf))).toEqual([600, NEUTRAL.hpf]);
  expect(valueAtBeat(hpf!, 8, NEUTRAL.hpf)).toBeCloseTo(300, 6);
});

describe('the notes', () => {
  it('are of the five of the live key, and after the turn of the next one', () => {
    inEach(({ live, next, plan, alone, turn, under }) => {
      const [first, second] = [live.key ?? next.key, next.key ?? live.key];
      const notes = hitsOf(plan).filter(({ note }) => note);
      const wrong = notes.filter(({ beat, note }) => {
        const [midi, key] = [hzToMidi(note!.hz), beat < turn ? first : second];
        const isInTune = Math.abs(midi - Math.round(midi)) < 1e-6;
        return !key || !isInTune || !fiveOf(key).has(pitchClass(Math.round(midi)));
      });
      expect(wrong).toEqual([]);
      expect(notes.filter(({ beat }) => beat < alone)).toEqual([]);
      // Under the next song there is only a bass, and none if its key is a guess.
      const last = notes.filter(({ beat }) => beat >= under);
      expect(last.filter((hit) => !isBass(hit) || !next.key)).toEqual([]);
    });
  });

  it('never ring over the turn, and there is one bass at a time', () => {
    inEach(({ plan, turn }) => {
      const notes = hitsOf(plan).filter(({ note }) => note);
      for (const { beat, note } of notes)
        if (beat < turn) expect(beat + note!.beats).toBeLessThanOrEqual(turn + 1e-9);
      const basses = notes.filter(isBass);
      for (const [i, { beat, note }] of basses.slice(0, -1).entries())
        expect(beat + note!.beats).toBeLessThanOrEqual(basses[i + 1]!.beat + 1e-9);
    });
  });

  it('are missing where nobody knows a key', () => {
    const unknown = [endOf('jazz', 130, { key: null }), endOf('rock', 124, { key: null })] as const;
    for (const routine of ['circle', 'chop', 'hush'] as const)
      expect(hitsOf(bridge(...unknown, HABITS, routine)).filter(({ note }) => note)).toEqual([]);
  });

  it('are there on both sides of the turn where only one key is known', () => {
    const [rock, house] = [endOf('rock', 124), endOf('house', 124)];
    const barsWithBass = (live: BridgeEnd, next: BridgeEnd) => {
      const basses = hitsOf(bridge(live, next, HABITS, 'swap')).filter(isBass);
      const bars = new Set(basses.map(({ beat }) => Math.floor(beat / 4)));
      // Before the turn it depends on the move.
      return [...bars].filter((bar) => bar !== 7);
    };
    const alone = [4, 5, 6, 8, 9, 10, 11];
    // Under the next song only if the key is its own.
    expect(barsWithBass(rock, { ...house, key: null })).toEqual(alone);
    expect(barsWithBass({ ...rock, key: null }, house)).toEqual([...alone, 12, 13, 14]);
  });

  it('go to the next key at the turn', () => {
    const rootsIn = (key: Tonic, from: number, to: number) => {
      const next = endOf('house', 124, { key });
      const plan = bridge(endOf('rock', 124), next, HABITS, 'swap');
      const basses = hitsOf(plan).filter((hit) => isBass(hit) && hit.beat >= from && hit.beat < to);
      return Math.round(hzToMidi(basses[0]!.note!.hz));
    };
    // The first chord of B is that of C, and under the next song there is only its own.
    expect(rootsIn({ tonic: 3, isMajor: true }, 16, 32)).toBe(36);
    expect(rootsIn({ tonic: 3, isMajor: true }, 48, 64)).toBe(39);
    expect(rootsIn(C_MAJOR, 48, 64)).toBe(36);
  });
});

describe('the pads', () => {
  const LOOPS: readonly Column[] = ['drums', 'hats', 'bass', 'chords', 'lead', 'perc', 'fill'];

  it('are lit one in each column at most', () => {
    inEach(({ plan }) => {
      for (const column of LOOPS) {
        const lit = plan.drums!.lit.filter((each) => each.column === column);
        const inOrder = lit.toSorted((a, b) => a.from - b.from);
        for (const [i, { from, to }] of inOrder.entries()) {
          expect(to).toBeGreaterThan(from);
          expect(to).toBeLessThanOrEqual((inOrder[i + 1]?.from ?? plan.beats) + 1e-9);
        }
      }
    });
  });

  it('are those of whoever leads for drums, bass and fills, with one other guest at most', () => {
    inEach(({ live, next, plan, turn }) => {
      if (live.genre === next.genre) return;
      for (let beat = 0.01; beat < plan.beats; beat += 1 / 2) {
        const guest = beat < turn ? next.genre : live.genre;
        const now = plan.drums!.lit.filter(({ from, to }) => from <= beat && to > beat);
        const guests = now.filter(({ genre }) => genre === guest).map(({ column }) => column);
        const others = guests.filter((column) => column !== 'chords' && column !== 'lead');
        expect(others.length).toBeLessThan(2);
        for (const column of others) expect(['hats', 'perc']).toContain(column);
      }
    });
  });

  it('never have an instrument of the percussion in another column', () => {
    const drumsOf = ({ column, genre, row }: LitPad): readonly string[] => {
      if (column === 'fill') return Object.keys(PADS[genre][row === 3 ? 'pickup' : 'fill']);
      const isDrums = column === 'drums' || column === 'hats' || column === 'perc';
      return isDrums ? Object.keys(PADS[genre][column][row - 1] ?? {}) : [];
    };
    inEach(({ plan }) => {
      const { lit } = plan.drums!;
      const isTaken = (pad: LitPad) =>
        lit
          .filter(({ column, from, to }) => column !== 'perc' && from < pad.to && to > pad.from)
          .some((other) => drumsOf(other).some((drum) => drumsOf(pad).includes(drum)));
      expect(lit.filter((pad) => pad.column === 'perc' && isTaken(pad))).toEqual([]);
    });
  });

  it('explain every stroke, but for the cymbals', () => {
    inEach(({ plan }) => {
      const { hits, lit } = plan.drums!;
      const isLit = ({ kit, beat }: Hit) =>
        lit.some(({ genre, from, to }) => genre === kit && from - 1e-9 <= beat && beat < to);
      expect(hits.filter((hit) => !isCymbal(hit) && !isLit(hit))).toEqual([]);
      expect(hits.filter(({ kit, drum }) => !instrumentsOf(kit).includes(drum))).toEqual([]);
    });
  });

  it('are all played sooner or later', () => {
    const lit = new Set<string>();
    const random = seededRandom(3);
    for (let seed = 0; seed < 1000; seed++) {
      const [from, to] = PAIRS[Math.floor(random() * PAIRS.length)]!;
      const plan = bridge(...pairOf(from, to, seed), { seed, routines: [] });
      for (const { genre, column, row } of plan.drums!.lit) lit.add(`${genre} ${column} ${row}`);
    }
    const all = GENRES.flatMap((genre) => [
      ...(['drums', 'hats', 'bass', 'chords', 'perc'] as const).flatMap((column) =>
        [1, 2, 3].map((row) => `${genre} ${column} ${row}`),
      ),
      ...[`${genre} lead 1`, `${genre} lead 2`, `${genre} fill 1`, `${genre} fill 3`],
    ]);
    expect(all.filter((pad) => !lit.has(pad))).toEqual([]);
  });

  it('change in turns where two players share a tune', () => {
    const plan = bridge(endOf('rock', 124), endOf('house', 124), HABITS, 'talk');
    const lead = plan.drums!.lit.filter(({ column }) => column === 'lead');
    expect(lead.map(({ genre, from, to }) => [genre, from, to])).toEqual([
      ...[
        ['rock', 16, 20],
        ['house', 20, 24],
        ['rock', 24, 28],
        ['house', 28, 32],
      ],
      ...[
        ['rock', 32, 36],
        ['house', 36, 40],
        ['house', 40, 48],
      ],
    ]);
  });
});

describe('the kick', () => {
  it('waits for the live song to leave, and is out before each drop', () => {
    inEach(({ live, next, routine, plan, alone, turn, end }) => {
      const beats = (is: (hit: Hit) => boolean) =>
        hitsOf(plan)
          .filter(is)
          .map(({ beat }) => beat);
      const kicks = beats(({ drum }) => KICKS.has(drum));
      expect(Math.min(...kicks)).toBeGreaterThanOrEqual(alone);
      for (const [line, { bars }] of [
        [turn, live],
        [end, next],
      ] as const) {
        const first = line - bars;
        // Only a stop begins with one.
        for (const beat of kicks) if (beat < line) expect(beat).toBeLessThanOrEqual(first);
        if (routine === 'hush') continue;
        for (const beat of beats(isBass)) if (beat < line) expect(beat).toBeLessThanOrEqual(first);
      }
    });
  });
});

describe('all of it', () => {
  it('is in order, inside the plan, and ends with a crash', () => {
    inEach(({ plan, end }) => {
      const beats = hitsOf(plan).map(({ beat }) => beat);
      expect(beats).toEqual([...beats].sort((a, b) => a - b));
      expect(beats[0]).toBeGreaterThanOrEqual(0);
      const last = hitsOf(plan).filter(({ beat }) => beat === end);
      expect(last.map(({ drum }) => drum)).toEqual(['crash', 'swell']);
      expect(beats.at(-1)).toBe(end);
      expect(hitsOf(plan).filter(({ gain }) => !(gain > 0 && gain < 8))).toEqual([]);
    });
  });

  it('is few enough strokes for a phone, with few enough at once', () => {
    let [most, together] = [0, 0];
    inEach((each) => {
      const hits = hitsOf(each.plan);
      most = Math.max(most, hits.length);
      const at = clockOf(each);
      const changes = hits.flatMap(({ drum, beat, note }) => {
        const start = at(beat);
        // The swell peaks on its beat. The others are over after that, as far as anybody hears.
        if (drum === 'swell')
          return [
            [start - 2, 1],
            [start, -1],
          ] as const;
        const stop = note ? at(beat + note.beats) : start + (drum === 'crash' ? 2 : 0.45);
        return [
          [start, 1],
          [stop, -1],
        ] as const;
      });
      let now = 0;
      for (const [, change] of changes.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])) {
        now += change;
        together = Math.max(together, now);
      }
    });
    expect(most).toBeLessThanOrEqual(800);
    expect(together).toBeLessThanOrEqual(24);
  });

  it('never leaves a hole while no song is heard, and never strikes twice by mistake', () => {
    inEach((each) => {
      const at = clockOf(each);
      const strokes = hitsOf(each.plan).filter(({ drum }) => drum !== 'swell');
      const beats = [...new Set(strokes.map(({ beat }) => beat))];
      const gaps = beats.slice(1).map((beat, i) => ({ beat, gapS: at(beat) - at(beats[i]!) }));
      const alone = gaps.filter(({ beat }) => beat > each.alone && beat <= each.under);
      expect(alone.filter(({ gapS }) => gapS > 1.5)).toEqual([]);
      // Two strokes that are meant to be one are heard as two from about here on.
      expect(gaps.filter(({ gapS }) => gapS > 0.0005 && gapS < 0.025)).toEqual([]);
    });
  });

  describe('begins over the live song', () => {
    const startOf = (routine: Routine, fades: boolean) => {
      const live = endOf('rock', 128, { fades });
      const { lanes, lit } = bridge(live, endOf('house', 128), HABITS, routine).drums!;
      const columns = (beat: number) =>
        new Set(lit.flatMap(({ column, from, to }) => (from <= beat && beat < to ? column : [])));
      return { at: [lanes.fader![0]![1], lanes.hpf![0]![1]], now: columns(0), later: columns(8) };
    };

    it('with little, and opens up', () => {
      const { at, now, later } = startOf('swap', false);
      expect(at).toEqual([0.8, 600]);
      expect([now, later]).toEqual([new Set(['hats']), new Set(['hats', 'drums', 'perc'])]);
    });

    it.each(ROUTINES)('with all of it where that has already faded, in a %s', (routine) => {
      const { at, now, later } = startOf(routine, true);
      expect(at).toEqual([1, 150]);
      expect(now).toEqual(later);
      // However little it begins with otherwise.
      expect([...now]).toEqual(expect.arrayContaining(['drums', 'hats']));
    });
  });

  it('strikes no drum and no key twice at once', () => {
    inEach(({ plan }) => {
      const places = hitsOf(plan).map(({ kit, drum, beat, note }) =>
        [drum, beat.toFixed(4), ...(note ? [kit, note.hz.toFixed(3)] : [])].join(' '),
      );
      expect(new Set(places).size).toBe(places.length);
    });
  });

  it('is as loud as the songs around it, counted with how the hands lean on the beat', () => {
    const [live, next] = [endOf('house', 124, { lufs: -12 }), endOf('rock', 124, { lufs: -15 })];
    const plan = bridge(live, next, HABITS, 'circle');
    // Halfway from the one to the other.
    const slot = { name: 'B1', from: 16, to: 24, beatS: 60 / 124, lufs: -13.5 } as const;
    const hits = hitsOf(plan).filter((hit) => hit.beat >= 16 && hit.beat < 24 && !isCymbal(hit));
    const strokes = hits.map(({ note, ...hit }) => ({
      ...{ ...hit, slot, gain: hit.gain / LEVELS[hit.drum] },
      ...(note && { note: { midi: hzToMidi(note.hz), beats: note.beats } }),
    }));
    const full = (drum: Instrument) =>
      strokes.find((stroke) => stroke.drum === drum && !stroke.isSoft)!.gain;
    expect(full('openHat') / full('clap')).toBeCloseTo(0.9, 9);
    // Nothing is left to turn.
    expect(turnsOfSlots(strokes).get('B1')).toBeCloseTo(0, 6);
  });

  it('is the same from the same seed, and another from the next', () => {
    const [live, next] = [endOf('cumbia', 100), endOf('rock', 124)];
    const plans = [1, 1, 2].map((seed) => bridge(live, next, { seed, routines: [] }));
    expect(plans[1]).toEqual(plans[0]);
    expect(plans[2]).not.toEqual(plans[0]);
  });

  it('has every instrument somewhere', () => {
    const heard = new Set<Instrument>(
      BRIDGES.flatMap(({ plan }) => hitsOf(plan).map(({ drum }) => drum)),
    );
    expect(INSTRUMENTS.filter((name) => !heard.has(name))).toEqual([]);
  });

  it('comes to every routine, and never to the last one again if it has a key', () => {
    const heard = new Set<Routine>();
    let routines: readonly Routine[] = [];
    for (let seed = 0; seed < 500; seed++) {
      const [from, to] = PAIRS[seed % PAIRS.length]!;
      const pair = pairOf(from, to, seed);
      const { routine } = bridge(...pair, { seed, routines }).drums!;
      if (pair.some(({ key }) => key)) expect(routine).not.toBe(routines[0]);
      routines = [routine, ...routines].slice(0, 2);
      heard.add(routine);
    }
    expect([...heard].toSorted()).toEqual(ROUTINES.toSorted());
  });
});

describe('its time', () => {
  it('goes over the turn on an even pulse where one tempo is double the other', () => {
    const hinges = BRIDGES.filter(({ routine }) => routine === 'hinge');
    // Of the same genre nobody could tell the pulse from the pads of the next one.
    const others = hinges.filter(({ live, next }) => live.genre !== next.genre);
    expect(others.length).toBeGreaterThan(20);
    for (const each of others) {
      const { live, next, plan, turn } = each;
      const at = clockOf(each);
      const start = turn - live.bars;
      const pulse = hitsOf(plan).filter(
        ({ drum, kit, beat }) =>
          drum === PADS[live.genre].pulse && kit === live.genre && beat >= start,
      );
      // A beat of the faster of the two.
      const everyS = 60 / (next.bpm < live.bpm ? 2 * next.bpm : next.bpm);
      expect(pulse.length).toBeGreaterThan(live.bars);
      for (const { beat } of pulse) {
        const steps = (at(beat) - at(start)) / everyS;
        expect(Math.abs(steps - Math.round(steps)) * everyS, each.name).toBeLessThan(0.001);
      }
    }
  });

  it('is 15 to 35 seconds long, whatever the songs', () => {
    for (let from = 60; from <= 190; from += 5)
      for (let to = 60; to <= 190; to += 5) {
        const [live, next] = [barsWith(from) * 4, barsWith(to) * 4];
        const alone = aloneBeatsS([from, to], [live, next]).reduce((sum, beatS) => sum + beatS);
        const lengthS = (live * 60) / from + alone + (next * 60) / to;
        expect(lengthS, `${from} to ${to}`).toBeGreaterThan(15);
        expect(lengthS, `${from} to ${to}`).toBeLessThan(36);
      }
  });

  it('can rest at the last tempo before the turn, so that a pulse goes on evenly', () => {
    const tempos = aloneBeatsS([95, 180], [8, 16], 2).map((beatS) => 60 / beatS);
    expect(tempos[5]).toBeGreaterThan(90.1);
    expect(tempos.slice(6, 8)).toEqual([90, 90].map((bpm) => expect.closeTo(bpm, 9)));
    expect(tempos[8]).toBeCloseTo(180, 9);
  });

  it.each([
    [140, 176],
    [175, 125],
    [120, 100],
    [175, 92],
    [88, 128],
  ])('goes from %i to %i without a jump, or to half or double of it', (from, to) => {
    const tempos = aloneBeatsS([from, to], [16, 16]).map((beatS) => 60 / beatS);
    // As it is felt: half and double the tempo are the same.
    const steps = [from, ...tempos, to].map((bpm) => Math.log2(bpm));
    for (const [i, now] of steps.slice(1).entries()) {
      const step = now - steps[i]!;
      const isTurn = i === 16;
      const felt = isTurn ? step - Math.round(step) : step;
      expect(Math.abs(felt)).toBeLessThan(0.5 / 16 + 1e-9);
    }
    // The next genre plays at its own tempo from its first beat.
    for (const bpm of tempos.slice(16)) expect(bpm).toBeCloseTo(to, 9);
  });
});
