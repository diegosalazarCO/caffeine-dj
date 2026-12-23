import { expect, it, vi } from 'vitest';
import { SoundDeck } from './sound-deck.ts';

const players = vi.hoisted(() => [] as { fail: () => void; load: () => Promise<void> }[]);

vi.mock('./stretch-deck.ts', () => ({
  StretchDeck: {
    create: async (_: unknown, fail: () => void) => {
      const player = {
        ...{ fail, load: vi.fn(async () => {}), takeOver: vi.fn(async () => {}) },
        ...{ abandon: vi.fn(), output: { connect: vi.fn() } },
      };
      players.push(player);
      return player;
    },
  },
}));
vi.mock('./deck-strip.ts', () => ({ DeckStrip: class {} }));
vi.mock('./decode.ts', () => ({ decode: async () => ({}) }));
vi.mock('./clock.ts', () => ({ clockReaches: async () => {} }));

it('takes the next file after one that broke every player', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const gaveUp = vi.spyOn(console, 'error').mockImplementation(() => {});
  const deck = await SoundDeck.create({ currentTime: 0 } as BaseAudioContext);
  await deck.load(new ArrayBuffer(4), false);
  for (let broken = 1; broken <= 4; broken++) {
    players.at(-1)!.fail();
    if (broken <= 3) await vi.waitFor(() => expect(players).toHaveLength(broken + 1));
    await new Promise((resolve) => setTimeout(resolve));
  }
  expect(gaveUp).toHaveBeenCalledOnce();

  await deck.load(new ArrayBuffer(4), false);
  expect(players).toHaveLength(5);
  expect(players.at(-1)!.load).toHaveBeenCalledOnce();
});
