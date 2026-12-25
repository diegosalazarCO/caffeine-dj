import { describe, expect, it } from 'vitest';
import { FakeEvening, PlayedEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import { openingOf, soundsOf } from './hand.ts';
import {
  keepsOf,
  newJam,
  nightOf,
  stepJam,
  wantsOf,
  type JamOptions,
  type JamState,
} from './jam.ts';
import { seededRandom } from '../lib/random.ts';
import { bytesOf, homesIn, isDrum, PAD_LAYERS, type StyleId } from './loops.ts';
import { MOST_DECODED_BYTES } from './ports.ts';
import { beatOf, type Clip } from './score.ts';
import { carries, layersIn } from './stacks.ts';

const pack = fakePack();

/** Up to the first score. */
async function begin(seed: number, locked: readonly StyleId[] = []): Promise<PlayedEvening> {
  const evening = new PlayedEvening({ pack, seed, nights: [], locked });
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

  it('names the opening first, and that of another genre once that is locked in', () => {
    const { state } = evening();
    const style = pack.styles.find((each) => each !== state.next.style)!;
    const [picked, score] = stepJam(state, {
      ...{ type: 'tap', tap: { type: 'lock', styles: [style] } },
      ...{ nowFrame: 0, ready: new Set(), atHand: new Set(pack.loops.keys()) },
    });
    expect(score).toBeNull();
    for (const each of [state, picked]) {
      const opening = openingOf(pack, each.next.hand);
      expect(wantsOf(each, 0).slice(0, opening.length)).toEqual(opening);
    }
    expect(picked.next.style).toBe(style);
  });

  it('begins with the first downbeat once the opening is decoded, and not before', () => {
    const { state } = evening();
    const atHand = new Set(pack.loops.keys());
    const start = { type: 'start', atFrame: 9600, nowFrame: 0, atHand } as const;
    const opening = openingOf(pack, state.next.hand);
    const [, early] = stepJam(state, { ...start, ready: new Set(opening.slice(1)) });
    expect(early).toBeNull();
    const [begun, score] = stepJam(state, { ...start, ready: new Set(opening) });
    expect(score).toMatchObject({ from: 0, tempo: [{ beat: 0, frame: 9600 }] });
    expect(begun.chapters[0]).toMatchObject({ style: state.next.style, way: 'open' });
    // It plays with these few loops for as long as nothing else comes.
    const known = new Set(opening);
    expect(score!.clips.every(({ sound }) => known.has(sound))).toBe(true);
  });

  it('opens with a style that the Mac still has', () => {
    const { state } = evening();
    const atHand = new Set(
      [...pack.loops.values()].flatMap(({ id, style }) => (style === 'cumbia' ? [id] : [])),
    );
    const [begun] = stepJam(state, {
      ...{ type: 'start', atFrame: 9600, nowFrame: 0, ready: atHand, atHand },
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

  it('has the rises and hits before anything that is only in the hand', () => {
    const wants = wantsOf(state, nowFrame);
    const written = new Set(state.clips.map(({ sound }) => sound));
    const { hand, room } = state.chapters.at(-1)!;
    const spare = soundsOf(pack, hand)
      .filter((id) => !written.has(id))
      .map((id) => wants.indexOf(id));
    const effects = [...pack.effects.values()].filter((effect) => effect.room === room);
    expect(spare.length).toBeGreaterThan(0);
    expect(Math.max(...effects.map(({ id }) => wants.indexOf(id)))).toBeLessThan(
      Math.min(...spare),
    );
  });

  it('keeps the drums of the variation that plays, while the next one is written already', () => {
    const early = new FakeEvening({ pack, seed: 4, nights: [] });
    early.start();
    const beat = () => beatOf(early.state.tempo, early.nowFrame);
    while (early.state.chapters.at(-1)!.from <= beat() || early.state.chapters.length < 2)
      early.goOn(1);
    const [playing, coming] = early.state.chapters.slice(-2);
    expect(coming!.from).toBeGreaterThan(beat());
    const wants = wantsOf(early.state, early.nowFrame);
    const written = new Set(early.state.clips.map(({ sound }) => sound));
    for (const layer of ['kick', 'hats'] as const)
      expect(wants.slice(0, written.size + 4)).toContain(playing!.hand[layer][0]);
  });

  it('has the next variation, and as files the ones that were shown beside it', () => {
    const fork = evening.fork();
    fork.tap({ type: 'browse', step: 1 });
    const first = fork.state.next;
    fork.tap({ type: 'browse', step: 1 });
    const { next } = fork.state;
    expect(wantsOf(fork.state, nowFrame)).toEqual(
      expect.arrayContaining([...soundsOf(pack, next.hand)]),
    );
    expect(keepsOf(fork.state, nowFrame)).toEqual(
      expect.arrayContaining([...openingOf(pack, first.hand)]),
    );
    fork.tap({ type: 'browse', step: -1 });
    expect(fork.state.next.hand).toEqual(first.hand);
    expect(keepsOf(fork.state, nowFrame)).toEqual(
      expect.arrayContaining([...openingOf(pack, next.hand)]),
    );
  });

  it('fits into the memory, but for a while in which one variation goes into the next', () => {
    const sizes = [21, 22, 23, 24, 25, 26].flatMap((seed) => {
      const other = new FakeEvening({ pack, seed, nights: [] });
      other.start();
      return Array.from({ length: 90 }, () => {
        const { state: later } = other.goOn(20);
        const isMixing = later.chapters.at(-1)!.turn[1] > beatOf(later.tempo, other.nowFrame);
        const wants = isMixing ? [] : wantsOf(later, other.nowFrame);
        return wants.reduce((sum, id) => sum + bytesOf(soundOf(id)), 0);
      });
    });
    expect(sizes.filter((size) => size > 0).length).toBeGreaterThan(200);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MOST_DECODED_BYTES);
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

describe('breaks and changes of tempo', () => {
  /** What the effects do, by the beat on which they begin, in a memory as small as that of a phone. */
  async function playEffects(seed: number, minutes: number, tapEveryS = Infinity) {
    // Three genres that do not share a tempo.
    const evening = await begin(seed, ['rock', 'house', 'cumbia']);
    const [endS, random] = [evening.nowS + 60 * minutes, seededRandom(seed)];
    let tapS = evening.nowS + tapEveryS;
    while (evening.nowS < endS) {
      evening.goOn(0.5, 0.5);
      await evening.fetch();
      if (evening.nowS < tapS) continue;
      tapS += tapEveryS;
      const { room: now } = evening.state.chapters.at(-1)!;
      const far = homesIn(pack).filter(({ style }) => !pack.rooms.get(style)!.includes(now));
      evening.tap({ type: 'lock', styles: [far[Math.floor(random() * far.length)]!.style] });
    }
    const now = beatOf(evening.state.tempo, evening.nowFrame);
    const effects = new Set<string>(
      evening.scores
        .flatMap(({ clips }) => clips)
        .flatMap(({ sound, from }) => {
          const effect = pack.effects.get(sound);
          return effect ? [`${effect.kind} ${effect.room} ${from}`] : [];
        }),
    );
    const heard = evening.state.chapters.filter(({ from }) => from < now);
    return { heard, now, has: (what: string) => effects.has(what) };
  }

  it.each([1, 2, 3, 4])('carry the energy over with a rise and a hit, night %i', async (seed) => {
    const { heard, now, has } = await playEffects(seed, 30);
    const missing: string[] = [];
    for (const [i, { way, from, phrases, room }] of heard.entries()) {
      const old = heard[i - 1];
      if (way === 'hinge') {
        if (!has(`rise ${old!.room} ${from - 8}`)) missing.push(`rise to ${from}`);
        if (!has(`hit ${room} ${from}`)) missing.push(`hit at ${from}`);
      }
      for (const phrase of phrases.filter((each) => each.from + each.beats < now)) {
        const end = phrase.from + phrase.beats;
        if (phrase.kind === 'break' && !has(`rise ${room} ${end - 8}`))
          missing.push(`rise in the break at ${phrase.from}`);
        if (phrase.kind === 'peak' && !has(`hit ${room} ${phrase.from}`))
          missing.push(`hit at the peak at ${phrase.from}`);
      }
    }
    expect(heard.filter(({ way }) => way === 'hinge').length).toBeGreaterThan(4);
    expect(missing).toEqual([]);
  });

  it('also do so when a tap asks for another tempo', async () => {
    const { heard, has } = await playEffects(5, 30, 45);
    const hinges = heard.filter(({ way }) => way === 'hinge');
    expect(hinges.length).toBeGreaterThan(8);
    const without = hinges.filter(({ from, room }) => !has(`hit ${room} ${from}`));
    expect(without).toEqual([]);
  });

  it('never leave a band alone, however slowly the loops come', async () => {
    let breaks = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const evening = await begin(seed);
      evening.loadS = 1.5;
      for (const endS = evening.nowS + 1500; evening.nowS < endS;) {
        evening.goOn(1, 1);
        await evening.fetch();
      }
      const { chapters } = evening.state;
      const phrases = chapters.flatMap((chapter) => chapter.phrases);
      const alone = phrases
        .filter(({ kind }) => kind !== 'hinge')
        .filter(({ halves }) => !halves.every(carries));
      expect(alone).toEqual([]);
      breaks += phrases.filter(({ kind }) => kind === 'break').length;
    }
    expect(breaks).toBeGreaterThan(36);
  });

  it('get a rise that is decoded only after its bars are written', () => {
    const atHand = new Set(pack.loops.keys());
    const everything = new Set([...atHand, ...pack.effects.keys()]);
    let nowS = 0;
    const happens = (state: JamState, type: 'start' | 'tick', ready: ReadonlySet<string>) =>
      stepJam(state, {
        ...(type === 'start' ? { type, atFrame: 9600 } : { type }),
        ...{ nowFrame: nowS * 48_000, ready, atHand },
      });
    let [state] = happens(newJam({ pack, seed: 3, nights: [] }), 'start', atHand);
    const planned = () => {
      const soon = beatOf(state.tempo, nowS * 48_000) + 1;
      const phrases = state.chapters.flatMap((chapter) => chapter.phrases);
      return phrases.find(({ kind, from }) => kind === 'break' && from > soon);
    };
    while (!planned()) {
      nowS++;
      [state] = happens(state, 'tick', atHand);
    }
    const isEffect = ({ layer }: Clip) => layer === 'fx';
    expect(state.clips.filter(isEffect)).toEqual([]);
    const [after] = happens(state, 'tick', everything);
    const { from, beats } = planned()!;
    const rise = after.clips.filter(isEffect).find(({ to }) => to === from + beats);
    expect(pack.effects.get(rise!.sound)).toMatchObject({ kind: 'rise', beats: 8 });
    const isLoop = (clip: Clip) => !isEffect(clip);
    expect(after.clips.filter(isLoop)).toEqual(state.clips.filter(isLoop));
  });

  it('let the bass go with the filter and not with the drums', () => {
    const chaptersOf = (seed: number) => {
      const evening = new FakeEvening({ pack, seed, nights: [], locked: ['metal', 'cumbia'] });
      evening.start();
      return evening.goOn(1500).state.chapters;
    };
    const hinges = [1, 2, 3]
      .map(chaptersOf)
      .flatMap((chapters) =>
        chapters.flatMap(({ phrases }, i) =>
          phrases.flatMap((phrase, j) =>
            phrase.kind === 'hinge'
              ? [[phrases[j - 1] ?? chapters[i - 1]!.phrases.at(-1)!, phrase]]
              : [],
          ),
        ),
      );
    expect(hinges.length).toBeGreaterThan(9);
    for (const [before, hinge] of hinges) {
      const { bass, kick } = before!.halves.at(-1)!;
      const stack = hinge!.halves[0]!;
      expect(layersIn(stack).filter((layer) => isDrum(layer) && layer !== 'hats')).toEqual([]);
      if (bass && kick) expect(stack.bass).toBe(bass);
    }
  });
});
