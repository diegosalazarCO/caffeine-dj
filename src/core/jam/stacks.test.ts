import { describe, expect, it } from 'vitest';
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import { fakePack } from './fake-pack.ts';
import { PAD_LAYERS, type PadLayer, type SoundId } from './loops.ts';
import { changesBetween, IN_PERC, isTwice, stacksOf, type Options } from './stacks.ts';
import type { Stack } from './state.ts';

const pack = fakePack();

/** The rules as they are said: every combination in the order of the options, the first layer slowest, and then what is left. */
function plainly(options: Options, before: Stack, mostChanges: number): readonly Stack[] {
  let all: readonly Stack[] = [{}];
  for (const layer of PAD_LAYERS)
    all = all.flatMap((stack) =>
      options[layer].map((sound) => (sound ? { ...stack, [layer]: sound } : stack)),
    );
  return all.filter(
    (stack) =>
      changesBetween(before, stack) <= mostChanges &&
      !(stack.riff && stack.voice) &&
      !IN_PERC.some((drum) => isTwice(pack, stack.perc, stack[drum])),
  );
}

/**
 * Up to three loops for each layer out of a few songs of one genre and tempo, so that some are of the same song. Two of
 * the songs have a percussion as well as a snare or hats. Silence is among them in any place, also after a loop.
 */
function anyOptions(random: () => number) {
  const [first] = pack.loops.values();
  const home = [...pack.loops.values()].filter(
    ({ style, room }) => style === first!.style && room === first!.room,
  );
  const songsWith = (...layers: readonly PadLayer[]) =>
    new Set(home.filter(({ layer }) => layers.includes(layer)).map(({ songId }) => songId));
  const beats = songsWith('snare', 'hats');
  const both = [...songsWith('perc')].filter((song) => beats.has(song)).slice(0, 2);
  const songs = [...new Set([...both, ...home.map(({ songId }) => songId)])].slice(0, 4);
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  const soundsIn = (layer: PadLayer): (SoundId | undefined)[] => {
    const loops = home.filter((loop) => loop.layer === layer && songs.includes(loop.songId));
    const some = Array.from({ length: Math.floor(3 * random()) }, () => pick(loops)?.id);
    const all = random() < 0.8 ? [undefined, ...some] : some.length ? some : [undefined];
    // The DJ names silence first. Half of the time it is anywhere here, as nothing says that it has to be first.
    return random() < 0.5 ? all : drawnInTurn(all, () => 1, random);
  };
  const options = {} as Record<PadLayer, readonly (SoundId | undefined)[]>;
  for (const layer of PAD_LAYERS) options[layer] = soundsIn(layer);
  // What sounded before can be something that cannot go on.
  const before: Partial<Record<PadLayer, SoundId>> = {};
  for (const layer of PAD_LAYERS) {
    const sound = pick(soundsIn(layer));
    if (sound && random() < 0.7) before[layer] = sound;
  }
  return { options: options satisfies Options, before: before satisfies Stack };
}

describe('the stacks that can follow', () => {
  it('are all that the rules allow and no other, in the order of the options', () => {
    const random = seededRandom(1);
    const sizes: number[] = [];
    let silentLater = 0;
    for (let i = 0; i < 300; i++) {
      const { options, before } = anyOptions(random);
      if (PAD_LAYERS.some((layer) => options[layer].indexOf(undefined) > 0)) silentLater++;
      for (const mostChanges of [0, 1, 2, 3, Infinity]) {
        const stacks = stacksOf(pack, options, before, mostChanges);
        const wanted = plainly(options, before, mostChanges);
        expect(stacks).toEqual(wanted);
        // The order of the layers in a stack is that of the pads, as the screen and the scores go through them.
        expect(stacks.map((stack) => Object.keys(stack))).toEqual(
          wanted.map((stack) => Object.keys(stack)),
        );
        sizes.push(stacks.length);
      }
    }
    expect(sizes.filter((size) => size === 0).length).toBeGreaterThan(50);
    expect(Math.max(...sizes)).toBeGreaterThan(200);
    expect(silentLater).toBeGreaterThan(100);
  });

  it('never have a riff with a voice, nor the percussion with the snare or the hats of its song', () => {
    const random = seededRandom(2);
    let [leads, twice] = [0, 0];
    for (let i = 0; i < 300; i++) {
      const { options, before } = anyOptions(random);
      if (options.riff.some(Boolean) && options.voice.some(Boolean)) leads++;
      const percs = options.perc.filter((sound) => sound !== undefined);
      if (
        IN_PERC.some((drum) =>
          options[drum].some((sound) => percs.some((perc) => isTwice(pack, perc, sound))),
        )
      )
        twice++;
      for (const stack of stacksOf(pack, options, before, Infinity)) {
        expect(stack.riff && stack.voice).toBeUndefined();
        for (const drum of IN_PERC) expect(isTwice(pack, stack.perc, stack[drum])).toBe(false);
      }
    }
    expect(Math.min(leads, twice)).toBeGreaterThan(30);
  });
});
