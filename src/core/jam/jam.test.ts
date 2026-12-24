import { describe, expect, it } from 'vitest';
import { FakeEvening, PlayedEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import { openingOf } from './hand.ts';
import { keepsOf, newJam, nightOf, stepJam, wantsOf, type JamOptions } from './jam.ts';
import { bytesOf, PAD_LAYERS, STYLES } from './loops.ts';
import { MOST_DECODED_BYTES } from './ports.ts';
import { beatOf } from './score.ts';

const pack = fakePack();

/** Up to the first score. */
async function begin(seed: number): Promise<PlayedEvening> {
  const evening = new PlayedEvening({ pack, seed, nights: [] });
  while (!evening.start()) {
    evening.nowS += 0.1;
    await evening.fetch();
  }
  return evening;
}

describe('before the start', () => {
  const evening = (options: Partial<JamOptions> = {}) =>
    new FakeEvening({ pack, seed: 1, nights: [], ...options });

  it('needs a whole number, because the dice are made of it', () => {
    expect(() => evening({ seed: 0.5 })).toThrow('whole number');
  });

  it('names the opening first, and a style that was tapped instead', () => {
    const { state } = evening();
    const style = STYLES.find((each) => each !== state.next.style)!;
    const [picked, score] = stepJam(state, {
      ...{ type: 'tap', tap: { type: 'style', style } },
      ...{ nowFrame: 0, ready: new Set(), atHand: new Set() },
    });
    expect(score).toBeNull();
    for (const each of [state, picked])
      expect(wantsOf(each, 0).slice(0, 4)).toEqual(openingOf(pack, each.next.hand));
    expect(picked.next.style).toBe(style);
  });

  it('begins with the first downbeat once the opening is decoded, and not before', () => {
    const { state } = evening();
    const atHand = new Set(pack.loops.keys());
    const start = { type: 'start', style: null, atFrame: 9600, nowFrame: 0, atHand } as const;
    const opening = openingOf(pack, state.next.hand);
    const [, early] = stepJam(state, { ...start, ready: new Set(opening.slice(1)) });
    expect(early).toBeNull();
    const [begun, score] = stepJam(state, { ...start, ready: new Set(opening) });
    expect(score).toMatchObject({ from: 0, tempo: [{ beat: 0, frame: 9600 }] });
    expect(begun.chapters[0]).toMatchObject({ style: state.next.style, way: 'open' });
    // It plays with four loops for as long as nothing else comes.
    const known = new Set(opening);
    expect(score!.clips.every(({ sound }) => known.has(sound))).toBe(true);
  });

  it('opens with a style that the Mac still has', () => {
    const { state } = evening();
    const atHand = new Set(
      [...pack.loops.values()].flatMap(({ id, style }) => (style === 'cumbia' ? [id] : [])),
    );
    const [begun] = stepJam(state, {
      ...{ type: 'start', style: 'rock', atFrame: 9600, nowFrame: 0, ready: atHand, atHand },
    });
    expect(begun.chapters[0]!.style).toBe('cumbia');
  });
});

describe('what has to be there', () => {
  const evening = new FakeEvening({ pack, seed: 2, nights: [] });
  evening.start();
  evening.goOn(100);
  const { state, nowFrame } = evening;
  const soundOf = (id: string) => (pack.loops.get(id) ?? pack.effects.get(id))!;

  it('is first what sounds now, and never more than can be decoded', () => {
    const wants = wantsOf(state, nowFrame);
    const now = beatOf(state.tempo, nowFrame);
    const heard = state.clips.filter(({ from, to }) => from <= now && (to === null || to > now));
    expect(new Set(wants.slice(0, heard.length))).toEqual(new Set(heard.map(({ sound }) => sound)));
    expect(new Set(wants).size).toBe(wants.length);
    expect(wants.reduce((sum, id) => sum + bytesOf(soundOf(id)), 0)).toBeLessThan(
      MOST_DECODED_BYTES,
    );
  });

  it('keeps the drums of the style that plays, while the next one is written already', () => {
    const early = new FakeEvening({ pack, seed: 4, nights: [] });
    early.start();
    const beat = () => beatOf(early.state.tempo, early.nowFrame);
    while (early.state.chapters.at(-1)!.from <= beat() || early.state.chapters.length < 2)
      early.goOn(1);
    const [playing, coming] = early.state.chapters.slice(-2);
    expect(coming!.from).toBeGreaterThan(beat());
    const wants = wantsOf(early.state, early.nowFrame);
    const written = new Set(early.state.clips.map(({ sound }) => sound));
    expect(wants.slice(0, written.size + 1)).toContain(playing!.hand.drums[0]);
  });

  it('holds an opening for every style as a file', () => {
    const keeps = new Set(keepsOf(state, nowFrame));
    for (const style of STYLES) {
      const hand = state.places.get(style)!;
      for (const id of openingOf(pack, hand)) expect(keeps).toContain(id);
    }
  });

  it('remembers what was heard, and nothing that is only planned', () => {
    const { route, sounds, seed } = nightOf(state, nowFrame);
    expect(seed).toBe(2);
    const now = beatOf(state.tempo, nowFrame);
    expect(route).toEqual(
      state.chapters.filter(({ from }) => from <= now).map(({ style }) => style),
    );
    const lines = state.lines.filter(({ from }) => from <= now);
    expect(new Set(sounds)).toEqual(new Set(lines.flatMap(({ stack }) => Object.values(stack))));
    expect(nightOf(newJam({ pack, seed: 3, nights: [] }), 0)).toEqual({
      seed: 3,
      route: [],
      sounds: [],
    });
  });

  it('says nothing new while nothing is new', () => {
    const fork = evening.fork();
    const scores = Array.from({ length: 40 }, () => {
      fork.nowS += 0.25;
      return fork.happens({ type: 'tick' });
    });
    expect(scores.filter((score) => score !== null).length).toBeLessThan(5);
  });
});

describe('a session that nobody touches', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'plays for half an hour without a gap, night %i',
    async (seed) => {
      const evening = await begin(seed);
      const startedS = evening.nowS;
      let silent = 0;
      while (evening.nowS < startedS + 1800) {
        evening.goOn(0.5, 0.5);
        await evening.fetch();
        const heard = evening.player.heardAt(evening.nowFrame);
        if (evening.nowS > startedS + 1 && !PAD_LAYERS.some((layer) => heard[layer])) silent++;
      }
      expect(silent).toBeLessThan(30);
      expect(evening.state.chapters.length).toBeGreaterThan(9);
    },
  );
});
