// What counts as too little, as a table and in evenings that were tampered with. The limits themselves are in the scores.
import { describe, expect, it } from 'vitest';
import { FakeEvening } from './fake-evening.ts';
import { fakePack } from './fake-pack.ts';
import type { PadLayer } from './loops.ts';
import { brokenRules, holes, nightFrom, type Bar, type Night } from './measures.ts';
import { carries, layersIn } from './stacks.ts';
import type { Stack } from './state.ts';

const pack = fakePack();
const stackOf = (...layers: readonly PadLayer[]): Stack =>
  Object.fromEntries(layers.map((layer) => [layer, layer]));

describe('a stack that can stand alone for some bars', () => {
  it.each<[readonly PadLayer[], boolean]>([
    [['band'], false],
    [['band', 'hats'], false],
    [['band', 'snare'], false],
    [['band', 'snare', 'hats'], false],
    [['band', 'riff'], true],
    [['band', 'voice'], true],
    [['band', 'bass'], true],
    [['band', 'perc'], true],
    [['snare', 'hats', 'perc', 'bass', 'riff'], false],
    [['voice'], false],
    [['kick'], false],
    [['kick', 'hats'], true],
    [['kick', 'band'], true],
    [[], false],
  ])('%j: %s', (layers, isEnough) => {
    expect(carries(stackOf(...layers))).toBe(isEnough);
  });
});

describe('too little for two bars or more', () => {
  const evening = new FakeEvening({ pack, seed: 4, nights: [] });
  evening.start();
  evening.goOn(1500, 10);
  const night = nightFrom(evening, 20);

  /** The same evening with only these layers in so many bars. */
  const thinned = (first: number, count: number, left: readonly PadLayer[]): Night => ({
    ...night,
    bars: night.bars.map((bar, i) => {
      const stack = left.map((layer) => [layer, bar.stack[layer] ?? layer]);
      return i >= first && i < first + count ? { ...bar, stack: Object.fromEntries(stack) } : bar;
    }),
  });
  const firstOf = (isIt: (bar: Bar) => boolean) => night.bars.findIndex(isIt);
  const inGroove = firstOf(({ phrase }) => phrase.kind === 'groove');

  it('is a broken rule, and a single bar is a breath', () => {
    const { beat } = night.bars[inGroove]!;
    const bare = ['snare', 'hats'] as const;
    expect(holes(pack, night)).toEqual([]);
    expect(holes(pack, thinned(inGroove, 1, bare))).toEqual([]);
    const [hole, ...others] = holes(pack, thinned(inGroove, 3, bare));
    expect(hole).toBe(`only snare and hats for 3 bars at beat ${beat}`);
    expect(others).toEqual([]);
    expect(brokenRules(pack, thinned(inGroove, 3, bare))).toContain(hole);
    expect(holes(pack, thinned(inGroove, 3, ['kick', 'hats']))).toEqual([]);
  });

  it('is meant in a hinge, in the last bars before a stop, and where the listener took something out', () => {
    const inHinge = firstOf(({ phrase }) => phrase.kind === 'hinge');
    expect(inHinge).toBeGreaterThan(0);
    expect(holes(pack, thinned(inHinge, 2, ['hats']))).toEqual([]);
    const atStop = firstOf(({ phrase }) => phrase.ending === 'stop') + 6;
    expect(holes(pack, thinned(atStop, 2, ['hats']))).toEqual([]);
    expect(holes(pack, thinned(atStop - 2, 2, ['hats']))).toHaveLength(1);
    const { beat } = night.bars[inGroove]!;
    const outs = [{ from: beat, to: beat + 128 }];
    expect(holes(pack, { ...thinned(inGroove, 3, ['hats']), outs })).toEqual([]);
  });
});

describe('the DJ alone', () => {
  const evenings = Array.from({ length: 24 }, (_, seed) => {
    const evening = new FakeEvening({ pack, seed: 300 + seed, nights: [] });
    evening.start();
    return evening.goOn(seed < 6 ? 1800 : 60, 10);
  });

  it('opens with percussion, and with a riff or a voice where one fits', () => {
    for (const { state } of evenings) {
      const { hand, phrases } = state.chapters[0]!;
      const { kind, halves } = phrases[0]!;
      expect(kind).toBe('open');
      expect(halves.every(carries)).toBe(true);
      expect(halves[0]!.perc).toBeDefined();
      const lead = halves[0]!.riff ?? halves[0]!.voice;
      expect(lead !== undefined).toBe(hand.riff.length + hand.voice.length > 0);
    }
  });

  it('leaves enough in every phrase but a hinge, and still has breaks', () => {
    const phrases = evenings
      .slice(0, 6)
      .flatMap(({ state }) => state.chapters.flatMap((chapter) => chapter.phrases));
    const bare = phrases
      .filter(({ kind, halves }) => kind !== 'hinge' && !halves.every(carries))
      .map(({ kind, halves }) => `${kind}: ${halves.map(layersIn).join(' | ')}`);
    expect(bare).toEqual([]);
    const breaks = phrases.filter(({ kind }) => kind === 'break').length;
    // Three hours: once every three minutes or more often.
    expect(breaks).toBeGreaterThan(60);
  });
});
