import { describe, expect, it } from 'vitest';
import { endOf, pairOf, PAIRS } from './bridge/fake-ends.ts';
import type { Drum } from './dsp/kit.ts';
import { GENRES } from './genre.ts';
import { seededRandom } from './lib/random.ts';
import { KICKS, PADS } from './pads.ts';
import { ROUTINES, type Routine } from './plan.ts';
import { choose, routineWeights, SCORES, type BridgeEnd, type Choice } from './routine.ts';

const unknown = { key: null };
const calm = { isCalm: true };
const near = endOf('rock', 124);
const far = endOf('rock', 150);

const chosen = (live: BridgeEnd, next: BridgeEnd, seed: number, routine?: Routine) =>
  choose(live, next, { seed, routines: [] }, seededRandom(seed), routine);
/** Everything that is drawn for one part of the choice in many bridges. */
const drawn = (part: keyof Choice, live: BridgeEnd, next: BridgeEnd, routine?: Routine) => {
  const seeds = Array.from({ length: 300 }, (_, seed) => seed);
  return [...new Set(seeds.map((seed) => chosen(live, next, seed, routine)[part]))].toSorted();
};

describe('the scores', () => {
  const scores = Object.entries(SCORES);

  it('have eight slots in every column', () => {
    for (const [, { drums, hats, bass, chords, lead, perc }] of scores)
      for (const column of [drums, hats, bass, chords, lead, perc]) expect(column).toHaveLength(8);
  });

  it('do what each routine is known for', () => {
    const { swap, climb, talk, circle, hush } = SCORES;
    const [B2, C1] = [3, 4];
    // The new hats come before the turn, and the old chords leave after it.
    expect([swap.hats[B2]!.side, swap.chords[C1]!.side]).toEqual(['b', 'a']);
    // Without kick and bass there is something to come back.
    expect([climb.drums[B2], climb.bass[B2]]).toEqual([{ side: 'a', row: 1 }, null]);
    expect([talk.lead[B2], talk.lead[C1]]).toEqual([
      ['a', 'b'],
      ['a', 'b'],
    ]);
    expect([...circle.chords.filter(Boolean), ...circle.lead.flat()]).toEqual([]);
    const thin = [...hush.drums, ...hush.bass].filter((pad) => pad?.row === 1);
    expect(thin).toHaveLength(8);
  });

  it('each begin in their own way over the live song', () => {
    const entrances = scores.map(([, { drums, hats, perc }]) =>
      JSON.stringify([drums, hats, perc].map((column) => column.slice(0, 2))),
    );
    expect(new Set(entrances).size).toBe(ROUTINES.length);
  });

  it('are heard in both halves over the live song, though its kick is the only one', () => {
    const struck = (pad: object) => Object.keys(pad).some((drum) => !KICKS.has(drum as Drum));
    for (const [name, { drums, hats, perc }] of scores)
      for (const genre of GENRES)
        for (const slot of [0, 1]) {
          const columns = { drums: drums[slot], hats: hats[slot] };
          const pads = Object.entries(columns).flatMap(([column, pad]) =>
            pad ? [PADS[genre][column as keyof typeof columns][pad.row - 1]!] : [],
          );
          const isHeard = pads.some(struck) || perc[slot]!.length > 0;
          expect(isHeard, `${genre}, ${name}, slot ${slot}`).toBe(true);
        }
  });

  it('leave drums and bass to whoever leads', () => {
    for (const [name, { drums, bass }] of scores)
      for (const column of [drums, bass])
        for (const [slot, pad] of column.entries())
          if (pad) expect(pad.side, `${name}, slot ${slot}`).toBe(slot < 4 ? 'a' : 'b');
  });

  it('have no pitch over the live song, and only a bass under the next one', () => {
    for (const [, { bass, chords, lead }] of scores) {
      expect(bass.slice(0, 2)).toEqual([null, null]);
      for (const slot of [0, 1, 6, 7]) expect([chords[slot], lead[slot]]).toEqual([null, []]);
    }
  });

  it('light at most one more pad of the other genre, besides chords and lead', () => {
    for (const [, { hats, perc }] of scores)
      for (let slot = 0; slot < 8; slot++) {
        const guest = slot < 4 ? 'b' : 'a';
        const guests = [hats[slot]?.side === guest, perc[slot]!.includes(guest)];
        expect(guests.filter(Boolean).length).toBeLessThan(2);
      }
  });
});

describe('the routine', () => {
  const weights = (live: BridgeEnd, next: BridgeEnd) => {
    const all = Object.entries(routineWeights(live, next));
    return Object.fromEntries(all.filter(([, weight]) => weight > 0));
  };

  it('is weighed by keys, tempo and energy', () => {
    const plain = { swap: 1, climb: 1.2, talk: 1, circle: 0.35, chop: 0.8 };
    expect(weights(near, near)).toEqual(plain);
    expect(weights(near, { ...near, ...unknown })).toEqual({ ...plain, talk: 0.7 });
    // Without a chord that rings on, all the others are silent between their strokes.
    expect(weights({ ...near, ...unknown }, { ...near, ...unknown })).toEqual({ circle: 1 });
    expect(weights(near, endOf('urban', 124))).toEqual({ ...plain, circle: 0.8 });
    const { climb: _, ...flat } = plain;
    expect(weights(near, { ...near, lands: false })).toEqual(flat);
    // Nobody rolls in jazz or in hip hop, and without a roll there is nothing to climb.
    for (const genre of ['jazz', 'hipHop'] as const)
      expect(weights(endOf(genre, 124), near)).toEqual(flat);
  });

  it('hides a jump of the tempo in a stop, and turns on a pulse where one is double the other', () => {
    expect(weights(near, far)).toEqual({ talk: 1, circle: 0.35, chop: 3 });
    // From 8 % on it is a jump.
    expect([133, 135].map((bpm) => weights(near, endOf('rock', bpm)).chop)).toEqual([0.8, 3]);
    const double = { climb: 1.2, talk: 1, circle: 0.35, chop: 0.8, hinge: 3 };
    expect(weights(endOf('rock', 88), endOf('rock', 174))).toEqual(double);
    expect(weights(endOf('rock', 174), endOf('rock', 88))).toEqual(double);
    const drums = [endOf('rock', 88, unknown), endOf('rock', 174, unknown)] as const;
    expect(weights(...drums)).toEqual({ circle: 1 });
  });

  it('is gentle with a calm song', () => {
    expect(weights({ ...near, ...calm }, far)).toEqual({ hush: 4, talk: 0.6, circle: 0.2 });
    expect(weights({ ...near, ...unknown }, { ...near, ...unknown, ...calm })).toEqual({
      circle: 1,
    });
  });

  it('is the last one again only where nothing else fits', () => {
    const drum = { ...near, ...unknown };
    const habits = { seed: 1, routines: ['circle'] as const };
    for (let seed = 0; seed < 20; seed++)
      expect(choose(drum, drum, habits, seededRandom(seed)).routine).toBe('circle');
  });

  it('is never the last one again, and seldom the one before', () => {
    const routines = ['talk', 'swap'] as const;
    const counts = { talk: 0, swap: 0, climb: 0 } as Record<Routine, number>;
    for (let seed = 0; seed < 2000; seed++) {
      const { routine } = choose(near, near, { seed, routines }, seededRandom(seed));
      counts[routine] = (counts[routine] ?? 0) + 1;
    }
    expect(counts.talk).toBe(0);
    // .4 of its weight of 1, against 1.2.
    expect(counts.swap / counts.climb).toBeGreaterThan(0.25);
    expect(counts.swap / counts.climb).toBeLessThan(0.42);
  });

  it('can be asked for, and all else is the same as if it had been drawn', () => {
    for (let seed = 0; seed < 50; seed++) {
      const choice = chosen(near, near, seed);
      expect(chosen(near, near, seed, choice.routine)).toEqual(choice);
    }
  });
});

describe('what the routine leaves open', () => {
  it('has the live song leave in a way that suits it', () => {
    expect(drawn('exit', near, near, 'swap')).toEqual(['cut', 'throw']);
    expect(drawn('exit', near, near, 'climb')).toEqual(['roll', 'throw']);
    // What fades away has nothing to throw or to repeat, and a gentle song is not chopped up.
    expect(drawn('exit', { ...near, fades: true }, near, 'climb')).toEqual(['cut']);
    expect(drawn('exit', near, { ...near, ...calm }, 'climb')).toEqual(['throw']);
    // An echo in a key that nobody knows would ring under notes in another.
    expect(drawn('exit', { ...near, ...unknown }, near, 'swap')).toEqual(['cut']);
    expect(drawn('exit', { ...near, ...unknown }, { ...near, ...unknown }, 'swap')).toEqual([
      ...['cut', 'throw'],
    ]);
  });

  it('draws the turn from what the live genre likes', () => {
    expect(drawn('turn', near, near, 'swap')).toEqual(['break', 'fill', 'stop', 'stutter']);
    expect(drawn('turn', near, near, 'hinge')).toEqual(['pulse']);
    expect(drawn('turn', near, near, 'climb')).toEqual(['roll']);
    // Nobody rolls in jazz, so there is a break in place of it.
    expect(drawn('turn', endOf('jazz', 130), near, 'climb')).toEqual(['break']);
    // Without a chord that rings on, a stop and a fill would be full of holes.
    const noKeys = [endOf('rock', 124, unknown), endOf('rock', 124, unknown)] as const;
    expect(drawn('turn', ...noKeys, 'swap')).toEqual(['break', 'stutter']);
    expect(drawn('turn', ...noKeys, 'circle')).toEqual(['break']);
    expect(drawn('turn', { ...near, ...calm }, near, 'swap')).toEqual(['break', 'fill', 'stop']);
    // Jazz says nothing about a stutter. It is only less likely then.
    expect(drawn('turn', endOf('jazz', 130), near, 'chop')).toEqual(['stop', 'stutter']);
  });

  it('draws the landing from what the next genre likes', () => {
    expect(drawn('landing', near, near, 'swap')).toEqual(['fill', 'lift', 'roll']);
    expect(drawn('landing', near, endOf('jazz', 130), 'swap')).toEqual(['fill', 'lift']);
    expect(drawn('landing', near, { ...near, ...calm }, 'swap')).toEqual(['fill', 'lift']);
    expect(drawn('landing', near, near, 'hush')).toEqual(['swell']);
  });

  it('comes to everything that is allowed within 1,000 bridges, and never to anything else', () => {
    const heard = new Set<string>();
    for (let seed = 0; seed < 1000; seed++) {
      const [live, next] = pairOf(...PAIRS[seed % PAIRS.length]!, seed);
      const { routine, exit, turn, landing, ...sides } = chosen(live, next, seed);
      heard.add(routine).add(`exit ${exit}`).add(`turn ${turn}`).add(`landing ${landing}`);
      for (const [what, { a, b }] of Object.entries(sides))
        heard.add(`${what} a${a}`).add(`${what} b${b}`);
      expect(routineWeights(live, next)[routine]).toBeGreaterThan(0);
      expect([...SCORES[routine].exits, 'cut']).toContain(exit);
      expect([...SCORES[routine].turns, 'break']).toContain(turn);
      expect(SCORES[routine].landings).toContain(landing);
      if (turn === 'roll') expect(PADS[live.genre].roll).not.toBe(null);
    }
    const each = (what: string, options: readonly (string | number)[]) =>
      options.map((option) => `${what} ${option}`);
    const bySide = (what: string, count: number) =>
      ['a', 'b'].flatMap((side) => Array.from({ length: count }, (_, i) => `${what} ${side}${i}`));
    expect([...heard].toSorted()).toEqual(
      [
        ...ROUTINES,
        ...each('exit', ['cut', 'throw', 'roll']),
        ...each('turn', ['fill', 'stop', 'stutter', 'break', 'roll', 'swell', 'pulse']),
        ...each('landing', ['fill', 'roll', 'lift', 'swell']),
        ...[...bySide('hook', 2), ...bySide('perc', 3), ...bySide('progression', 3)],
      ].toSorted(),
    );
  });
});
