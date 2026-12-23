import { describe, expect, it } from 'vitest';
import { aloneBeatsS, barsWith, bridge, turnsOf, type BridgeEnd } from './bridge.ts';
import { BASSES } from './dsp/kit.ts';
import { GENRES, type Genre } from './genre.ts';
import { GROOVES, STEPS_PER_BAR } from './grooves.ts';
import { KILL_DB, laneAt, NEUTRAL, valueAtBeat, type Hit, type Plan } from './plan.ts';

const [C, E_FLAT] = [0, 3];
const songIn = (genre: Genre, bpm: number, root: number | null = C): BridgeEnd => ({
  ...{ genre, bpm, root },
  ...{ bars: barsWith(bpm), isTriplet: false },
});
const hitsOf = ({ drums }: Plan) => drums!.hits;
const isBass = ({ drum }: Hit) => (BASSES as readonly string[]).includes(drum);
const pairs = GENRES.flatMap((from) => GENRES.map((to) => [from, to] as const));

describe.each(pairs)('from %s to %s', (from, to) => {
  // One side is slow and the other fast, so the two are not equally long.
  const [live, next] = [songIn(from, 140, C), songIn(to, 92, E_FLAT)];
  const plan = bridge(live, next);
  const [alone, turn, under, end] = turnsOf(live.bars, next.bars);
  const beats = Array.from({ length: plan.beats * 4 }, (_, i) => i / 4);

  it('never lets both songs be heard together', () => {
    expect([alone, turn, under, end]).toEqual([16, 32, 40, 48]);
    expect(plan.beats).toBe(end);
    expect(plan.drums!.aloneBeats).toEqual([alone, under]);
    for (const beat of beats) {
      expect(laneAt(plan, 'outgoing', 'fader', beat) > 0).toBe(beat < alone);
      expect(laneAt(plan, 'incoming', 'fader', beat) > 0).toBe(beat >= under);
    }
    expect(laneAt(plan, 'incoming', 'fader', end)).toBe(1);
  });

  it('has one bass at a time, and only one note of it', () => {
    const notes = hitsOf(plan).filter(isBass);
    for (const [i, { beat, note }] of notes.entries()) {
      expect(beat).toBeGreaterThanOrEqual(alone);
      expect(beat + note!.beats).toBeLessThanOrEqual((notes[i + 1]?.beat ?? end) + 1e-9);
    }
    expect(laneAt(plan, 'incoming', 'low', end - 1 / 4)).toBe(KILL_DB);
    expect(laneAt(plan, 'incoming', 'low', end)).toBe(0);
    for (const beat of beats.filter((each) => each < alone))
      expect(valueAtBeat(plan.drums!.lanes.hpf!, beat, NEUTRAL.hpf)).toBeGreaterThan(149);
  });

  it('plays the drums of the one, then those of the other', () => {
    const kitOf = (genre: Genre) => {
      const { layers, fill, bass } = GROOVES[genre];
      return new Set<string>([
        ...layers.map(({ drum }) => drum),
        ...[...Object.keys(fill), bass.instrument, 'crash'],
      ]);
    };
    for (const { drum, beat } of hitsOf(plan))
      expect(kitOf(beat < turn ? from : to).has(drum), `${drum} at ${beat}`).toBe(true);
  });

  it('never leaves two beats without a stroke, and gives all in order and inside the plan', () => {
    const at = hitsOf(plan).map(({ beat }) => beat);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at.at(-1)).toBe(end);
    for (const [i, beat] of at.slice(1).entries()) expect(beat - at[i]!).toBeLessThan(2);
  });
});

describe('the layers', () => {
  const plan = bridge(songIn('house', 124), songIn('rock', 124));
  const firstOf = (drum: string) => hitsOf(plan).find((hit) => hit.drum === drum)!.beat;

  it('join in one by one, and the kick waits for the drop', () => {
    expect(['hat', 'openHat', 'clap', 'clubKick'].map((drum) => Math.floor(firstOf(drum)))).toEqual(
      [0, 4, 9, 16],
    );
  });

  it('are written in whole bars, with strokes that exist', () => {
    for (const { layers, fill } of Object.values(GROOVES))
      for (const bar of [...layers.flatMap(({ bars }) => bars), ...Object.values(fill)])
        expect(bar).toMatch(new RegExp(`^[xo.]{${STEPS_PER_BAR}}$`));
  });
});

describe('its bass', () => {
  const notesOf = (live: number | null, next: number | null) => {
    const hits = hitsOf(bridge(songIn('jazz', 130, live), songIn('jazz', 130, next)));
    const hz = hits.filter((hit) => isBass(hit)).map(({ beat, note }) => [beat, note!.hz] as const);
    return (from: number, to: number) =>
      [...new Set(hz.filter(([beat]) => beat >= from && beat < to).map(([, each]) => each))]
        .map((each) => Math.round(each * 10) / 10)
        .sort((a, b) => a - b);
  };

  it('plays first notes, fifths and octaves of one key and then of the other', () => {
    const notes = notesOf(C, E_FLAT);
    expect(notes(16, 32)).toEqual([65.4, 98, 130.8]);
    expect(notes(32, 64)).toEqual([77.8, 116.5, 155.6]);
  });

  it('is silent under a song whose key is a guess, and in no key at all', () => {
    expect(notesOf(C, null)(32, 48)).toEqual([65.4, 98, 130.8]);
    expect(notesOf(C, null)(48, 64)).toEqual([]);
    expect(notesOf(null, null)(0, 64)).toEqual([]);
  });
});

describe('its time', () => {
  it('lets the ride swing alone, and follows the song when there is one', () => {
    const offbeats = (next: BridgeEnd, from: number, to: number) => {
      const rides = hitsOf(bridge(songIn('jazz', 130), next)).filter(({ drum }) => drum === 'ride');
      const parts = rides.map(({ beat }) => beat).filter((beat) => beat >= from && beat < to);
      return [...new Set(parts.map((beat) => Math.round((beat % 1) * 100) / 100))].sort();
    };
    const straight = songIn('jazz', 130);
    expect(offbeats(straight, 32, 48)).toEqual([0, 0.65]);
    expect(offbeats(straight, 48, 60)).toEqual([0, 0.5]);
    expect(offbeats({ ...straight, isTriplet: true }, 48, 60)).toEqual([0, 0.67]);
  });

  it('plays a slow groove at half speed over a fast song', () => {
    const kicks = (bpm: number) =>
      hitsOf(bridge(songIn('urban', bpm), songIn('urban', bpm)))
        .filter(({ drum, beat }) => drum === 'deepKick' && beat >= 16 && beat < 24)
        .map(({ beat }) => beat);
    expect(kicks(120)).toEqual([16, 17, 18, 19, 20, 21, 22, 23]);
    expect(kicks(180)).toEqual([16, 18, 20, 22]);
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
