import { beforeEach, expect, it, vi } from 'vitest';
import { SoundNotStarted, SourceUnreachable } from '../core/ports.ts';
import { loadWorklets } from './engine.ts';
import { WebMixer } from './web-mixer.ts';

const playback = { start: async () => {}, pause: async () => {} };
const file = new ArrayBuffer(4);

/** As much of a running context as a mixer needs until it builds its nodes. */
function contextWith(audioWorklet?: { addModule(url: string): Promise<void> }) {
  return { state: 'running', currentTime: 1, audioWorklet } as unknown as BaseAudioContext;
}

/** Like a browser, it never asks again for an address that failed. */
function flakyWorklet() {
  const network = { down: true };
  const requests: string[] = [];
  const answers = new Map<string, Promise<void>>();
  const fetch = async (url: string) => {
    requests.push(url);
    if (network.down && url.includes('echo')) throw new Error('Unable to load a module');
  };
  const addModule = (url: string) => {
    if (!answers.has(url)) answers.set(url, fetch(url));
    return answers.get(url)!;
  };
  return { network, requests, worklet: { addModule } };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

it('asks again for a file that did not arrive, and only for that one', async () => {
  const { network, requests, worklet } = flakyWorklet();
  const ctx = contextWith(worklet);
  // The head start and the tap can wait for the same file.
  const both = await Promise.allSettled([loadWorklets(ctx), loadWorklets(ctx)]);
  for (const result of both)
    expect(result).toMatchObject({ reason: expect.any(SourceUnreachable) });
  expect(requests).toHaveLength(6);
  network.down = false;
  await loadWorklets(ctx);
  await loadWorklets(ctx);
  expect(requests).toHaveLength(7);
  expect(requests[6]).toContain('echo');
});

it('says that the sound is to blame, not the file, and tries again with the next one', async () => {
  const { requests, worklet } = flakyWorklet();
  const mixer = new WebMixer(contextWith(worklet), playback);
  await mixer.resume();
  await expect(mixer.load('A', file, false)).rejects.toThrow(SourceUnreachable);
  const before = requests.length;
  await expect(mixer.load('A', file, false)).rejects.toThrow(SourceUnreachable);
  expect(requests.length).toBe(before + 1);

  const insecure = new WebMixer(contextWith(), playback);
  await insecure.resume();
  for (let tries = 0; tries < 2; tries++)
    await expect(insecure.load('A', file, false)).rejects.toThrow(SoundNotStarted);
});
