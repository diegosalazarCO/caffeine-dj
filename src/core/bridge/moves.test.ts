import { describe, expect, it } from 'vitest';
import { GENRES } from '../genre.ts';
import { fiveOf } from '../harmony.ts';
import { pitchClass } from '../lib/pitch.ts';
import { KICKS, PADS, type Move } from '../pads.ts';
import { SCORES, type BridgeEnd, type Choice } from '../routine.ts';
import { C_MAJOR, choiceOf, endOf } from './fake-ends.ts';
import { perform } from './perform.ts';

const ROCK = endOf('rock', 124);
const [TURN, END] = [32, 64];

/** What a drum does in a window, in beats before the line, with how hard it is played. */
const windowOf = (
  drum: string,
  choice: Partial<Choice>,
  [live, next]: readonly [BridgeEnd, BridgeEnd] = [ROCK, ROCK],
  line = TURN,
) => {
  const { strokes } = perform(live, next, choiceOf(choice));
  const here = strokes.filter(({ beat }) => beat >= line - live.bars && beat < line);
  return here
    .filter((stroke) => stroke.drum === drum)
    .map(({ beat, gain }) => [line - beat, Math.round(gain * 1000) / 1000]);
};
const beatsOf = (strokes: readonly (readonly number[])[]) => strokes.map(([before]) => before);

it('over the live song a pickup leads in, and the fill of the genre is kept for the turn', () => {
  const [ALONE, choice] = [16, { turn: 'fill' }] as const;
  const live = [ROCK, ROCK] as const;
  // Time and a backbeat for two beats, then snare and floor tom together: "and four and".
  expect(beatsOf(windowOf('rockHat', choice, live, ALONE))).toEqual([4, 3.5, 3, 2.5, 2]);
  expect(beatsOf(windowOf('rockSnare', choice, live, ALONE))).toEqual([3, 1.5, 1, 0.5]);
  expect(beatsOf(windowOf('lowTom', choice, live, ALONE))).toEqual([1.5, 1, 0.5]);
  expect(windowOf('highTom', choice, live, ALONE)).toEqual([]);
  // A short window has the end of it, and before the next song there is the fill again.
  const slow = endOf('rock', 100);
  expect(beatsOf(windowOf('lowTom', choice, [slow, slow], 8))).toEqual([1.5, 1, 0.5]);
  expect(beatsOf(windowOf('lowTom', choice, live, END))).toEqual([1, 0.5, 0.25]);
  const { lit } = perform(ROCK, ROCK, choiceOf(choice));
  const fills = lit.filter(({ column }) => column === 'fill');
  expect(fills.map(({ row, to }) => [row, to])).toEqual([
    ...[
      [3, ALONE],
      [1, TURN],
      [1, END],
    ],
  ]);
});

describe('before the turn', () => {
  it('a fill ends on the line, without its kick', () => {
    expect(beatsOf(windowOf('rockSnare', { turn: 'fill' }))).toEqual([4, 3.5, 3.25, 3, 2.5, 2.25]);
    expect(beatsOf(windowOf('lowTom', { turn: 'fill' }))).toEqual([1, 0.5, 0.25]);
    expect(windowOf('rockKick', { turn: 'fill' })).toEqual([]);
  });

  it('a short window has the end of the fill', () => {
    const slow = endOf('rock', 100);
    const { strokes } = perform(slow, slow, choiceOf());
    const toms = strokes.filter(({ drum, beat }) => drum === 'highTom' && beat > 8 && beat < 16);
    expect(toms.map(({ beat }) => beat)).toEqual([14, 14.5, 14.75]);
  });

  it('a fill at double speed is played twice, so that it still ends on the line', () => {
    const fast = endOf('drumAndBass', 115);
    const hats = beatsOf(windowOf('hat', { turn: 'fill' }, [fast, fast]));
    expect(hats).toEqual(Array.from({ length: 16 }, (_, i) => 4 - i / 4));
  });

  it('a stop is one stroke of everything, and then the hats', () => {
    for (const drum of ['rockKick', 'rockSnare'])
      expect(windowOf(drum, { turn: 'stop' })).toEqual([[4, 1]]);
    expect(windowOf('picked', { turn: 'stop' })).toEqual([[4, 1]]);
    expect(beatsOf(windowOf('rockHat', { turn: 'stop' }))).toEqual([3, 2, 1]);
  });

  it('a stutter gets faster and louder, after two thin beats', () => {
    expect(windowOf('rockSnare', { turn: 'stutter' })).toEqual([
      [3, 1],
      ...[
        [2, 0.5],
        [1.5, 0.583],
        [1, 0.667],
        [0.75, 0.75],
        [0.5, 0.833],
        [0.25, 0.917],
      ],
    ]);
    const triplet = endOf('rock', 124, { isTriplet: true });
    const steps = beatsOf(windowOf('rockSnare', { turn: 'stutter' }, [triplet, triplet])).slice(1);
    const thirds = [2, 5 / 3, 4 / 3, 1, 5 / 6, 4 / 6, 3 / 6, 2 / 6, 1 / 6];
    expect(steps).toEqual(thirds.map((before) => expect.closeTo(before, 9)));
  });

  it('a roll grows, and is twice as fast in its second half', () => {
    const roll = windowOf('rockSnare', { routine: 'climb', turn: 'roll' });
    expect(beatsOf(roll)).toEqual([...[4, 3.5, 3, 2.5], ...[2, 1.75, 1.5, 1.25, 1, 0.75]]);
    const gains = roll.map(([, gain]) => gain!);
    expect(gains).toEqual([...gains].sort((a, b) => a - b));
    expect([gains[0], gains.at(-1)]).toEqual([0.35, 0.878]);
    // It begins with a soft hand, and not only turned down.
    const { strokes } = perform(ROCK, ROCK, choiceOf({ routine: 'climb', turn: 'roll' }));
    const isRoll = ({ drum, beat }: (typeof strokes)[number]) =>
      drum === 'rockSnare' && beat >= TURN - 4 && beat < TURN;
    const soft = strokes.filter((stroke) => isRoll(stroke) && stroke.isSoft);
    expect(soft.map(({ beat }) => TURN - beat)).toEqual([4, 3.5]);
  });

  it('a roll lets go half a beat before the drop, but not under the next song, which fills the gap', () => {
    const roll = { routine: 'climb', turn: 'roll', landing: 'roll' } as const;
    const last = (line: number) => windowOf('rockSnare', roll, [ROCK, ROCK], line).at(-1)![0];
    expect([last(TURN), last(END)]).toEqual([0.75, 0.25]);
  });

  it('a roll has the tune beside it, and percussion only under the next song', () => {
    const climb = { routine: 'climb', turn: 'roll' } as const;
    expect(beatsOf(windowOf('twang', climb))).toEqual([4, 3.25, 2.5, 2, 1.5]);
    expect(windowOf('tambourine', climb)).toEqual([]);
    const landing = windowOf('tambourine', { landing: 'roll' }, [ROCK, ROCK], END);
    expect(beatsOf(landing)).toEqual([3, 1]);
  });

  it('a break keeps the hats and the percussion', () => {
    expect(windowOf('rockSnare', { turn: 'break' })).toEqual([]);
    expect(windowOf('rockHat', { turn: 'break' })).toHaveLength(8);
    expect(beatsOf(windowOf('tambourine', { turn: 'break' }))).toEqual([3, 1]);
    // Also in a routine that has no percussion there.
    expect(beatsOf(windowOf('tambourine', { routine: 'talk', turn: 'break' }))).toEqual([3, 1]);
  });

  it('a swell keeps the thin bass and the tune', () => {
    const hush = { routine: 'hush', turn: 'swell' } as const;
    expect(beatsOf(windowOf('picked', hush))).toEqual([4, 2.5, 2, 0.5]);
    expect(beatsOf(windowOf('twang', hush))).toEqual([4, 3.25, 2.5, 2, 1.5]);
  });

  it('cymbals swell up to the turn where the move does not lead into it by itself', () => {
    const swells = (turn: Move) =>
      perform(ROCK, ROCK, choiceOf({ turn }))
        .strokes.filter(({ drum }) => drum === 'swell')
        .map(({ beat }) => beat);
    for (const turn of ['roll', 'break', 'swell'] as const)
      expect(swells(turn)).toEqual([TURN, END]);
    for (const turn of ['fill', 'stop', 'stutter', 'pulse'] as const)
      expect(swells(turn)).toEqual([END]);
  });

  it('a pulse goes on through the first bar of the next genre, and gets quieter', () => {
    const double = [endOf('rock', 90), endOf('cumbia', 178)] as const;
    const pulse = (live: BridgeEnd, next: BridgeEnd) => {
      const { strokes } = perform(live, next, choiceOf({ routine: 'hinge', turn: 'pulse' }));
      const [turn, { pulse: drum }] = [2 * 4 * live.bars, PADS[live.genre]];
      const isPulse = (each: (typeof strokes)[number]) =>
        each.drum === drum && each.beat >= turn - live.bars && each.beat < turn + 4;
      return strokes.filter(isPulse).map(({ beat, gain }) => [beat - turn, gain]);
    };
    // Half beats become beats.
    expect(pulse(...double)).toEqual([
      ...[-2, -1.5, -1, -0.5].map((beat) => [beat, 1]),
      ...[0, 1, 2, 3].map((beat) => [beat, expect.closeTo(0.85 ** beat, 9)]),
    ]);
    // Beats become half beats.
    expect(pulse(double[1], endOf('rock', 90)).map(([beat]) => beat)).toEqual([
      ...[-4, -3, -2, -1],
      ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    ]);
    // Where the beats of the next genre swing, only the whole ones.
    const intoTriplets = pulse(double[1], endOf('rock', 90, { isTriplet: true }));
    expect(intoTriplets.map(([beat]) => beat)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3]);
  });
});

describe('before the next song', () => {
  it('a lift takes the kick away, and nothing else comes', () => {
    const landing = { landing: 'lift' } as const;
    expect(windowOf('rockKick', landing, [ROCK, ROCK], END)).toEqual([]);
    expect(beatsOf(windowOf('rockSnare', landing, [ROCK, ROCK], END))).toEqual([3, 1]);
  });
});

describe('the chord that is held before the turn', () => {
  const held = (choice: Partial<Choice>, live: BridgeEnd, next: BridgeEnd) => {
    const { strokes } = perform(live, next, choiceOf(choice));
    const start = 2 * 4 * live.bars - live.bars;
    const last = strokes.filter(({ note, beat }) => note && beat === start && note.beats > 1);
    return last.map(({ drum, note }) => [drum, note!.midi, note!.beats]);
  };
  const inKey = (tonic: number) => ({ key: { tonic, isMajor: true } });

  it('has notes that both keys have', () => {
    const [live, next] = [endOf('house', 124), endOf('rock', 124, inKey(2))];
    const chord = held({ turn: 'break' }, live, next);
    expect(chord.map(([drum, , beats]) => [drum, beats])).toEqual(Array(3).fill(['stab', 2]));
    for (const [, midi] of chord)
      for (const key of [C_MAJOR, next.key!])
        expect(fiveOf(key)).toContain(pitchClass(midi as number));
  });

  it('is a power chord on a guitar', () => {
    // Struck once: it rings through the whole window, and a second stroke would only be another attack in the silence.
    const next = (bpm: number) => endOf('house', bpm, inKey(2));
    expect(held({ turn: 'stop' }, ROCK, next(124))).toEqual([['strum', 50, 4]]);
    // Unless the band slows down so much that it would be over 0.2 s before the drop.
    expect(held({ turn: 'stop' }, ROCK, next(92))).toEqual([['strum', 50, 2]]);
    // Half the tempo is the same one, with two beats for each.
    expect(held({ turn: 'stop' }, endOf('rock', 160), next(80))).toEqual([['strum', 50, 4]]);
  });

  it('comes back in the middle of its window, more quietly, and lasts until the turn', () => {
    // No recording rings for that long: what died away early left a hole of 0.4 s before the drop.
    const chord = (before: number) => {
      const { strokes } = perform(endOf('house', 124), ROCK, choiceOf({ turn: 'break' }));
      return strokes.filter(({ drum, beat }) => drum === 'stab' && beat === TURN - before);
    };
    const [first, again] = [chord(4), chord(2)];
    expect(first).toHaveLength(3);
    expect(again.map(({ note }) => note)).toEqual(first.map(({ note }) => note));
    expect(again[0]!.note!.beats).toBe(2);
    expect(again[0]!.gain / first[0]!.gain).toBeCloseTo(0.6, 9);
  });

  it.each(['stop', 'stutter', 'pulse', 'fill', 'break', 'roll'] as const)(
    'is the live one in a %s where the keys share too little, or the band would be silent in between',
    (turn) => {
      const far = endOf('rock', 124, inKey(6));
      const chord = held({ turn }, endOf('house', 124), far);
      expect(chord.map(([drum, , beats]) => [drum, beats])).toEqual(Array(3).fill(['stab', 2]));
      for (const [, midi] of chord) expect(fiveOf(C_MAJOR)).toContain(pitchClass(midi as number));
      // The last chord of the progression in C major, on D.
      expect(held({ turn }, ROCK, far)).toEqual([['strum', 50, 4]]);
    },
  );

  it('is left out where nobody knows a key', () => {
    const unknown = endOf('rock', 124, { key: null });
    expect(held({ turn: 'break' }, unknown, unknown)).toEqual([]);
  });

  it('comes even in a routine without chords', () => {
    // From whoever still leads. In C major the last chord of the progression is that on D.
    for (const turn of SCORES.circle.turns)
      expect(held({ routine: 'circle', turn }, ROCK, endOf('house', 124))).toEqual([
        ['strum', 50, 4],
      ]);
  });
});

it('no kick plays in a window, except in the first stroke of a stop', () => {
  const moves: readonly Move[] = ['fill', 'stop', 'stutter', 'break', 'lift'];
  for (const genre of GENRES)
    for (const move of moves) {
      const song = endOf(genre, 124);
      const { strokes } = perform(song, song, choiceOf({ turn: move }));
      const kicks = strokes.filter(
        ({ drum, beat }) => KICKS.has(drum) && beat >= TURN - 4 && beat < TURN,
      );
      expect(kicks.map(({ beat }) => beat)).toEqual(move === 'stop' ? [TURN - 4] : []);
    }
});
