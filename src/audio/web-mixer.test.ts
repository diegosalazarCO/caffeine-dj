import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundCommand } from '../core/conductor/state.ts';
import { timeOfBar, type Deck } from '../core/deck.ts';
import { SOUNDS, steadyTrack } from '../core/fake-tracks.ts';
import { KIT_FILES } from '../core/kit-files.ts';
import { SoundNotStarted, SourceUnreachable } from '../core/ports.ts';
import { planMix } from '../core/transition.ts';
import type { BandSounds } from './band-sounds.ts';
import { loadWorklets } from './engine.ts';
import { useFakeAudio } from './fake-audio.ts';
import { WebMixer } from './web-mixer.ts';

const playback = { start: async () => {}, pause: async () => {} };
const file = new ArrayBuffer(4);

/** As much of a running context as a mixer needs until it builds its nodes. */
function contextWith(audioWorklet?: { addModule(url: string): Promise<void> }) {
  const clock = { state: 'running', currentTime: 1, sampleRate: 4000 };
  return { ...clock, audioWorklet } as unknown as BaseAudioContext;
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
  await expect(mixer.load('A', file)).rejects.toThrow(SourceUnreachable);
  const before = requests.length;
  await expect(mixer.load('A', file)).rejects.toThrow(SourceUnreachable);
  expect(requests.length).toBe(before + 1);

  const insecure = new WebMixer(contextWith(), playback);
  await insecure.resume();
  for (let tries = 0; tries < 2; tries++)
    await expect(insecure.load('A', file)).rejects.toThrow(SoundNotStarted);
});

it('repeats in time with our own band while that leads from one tempo to another', () => {
  const songLike = (genre: 'rock' | 'house', bpm: number) =>
    steadyTrack(bpm, { sound: SOUNDS[genre] });
  const live: Deck = {
    ...{ id: 'A', analysis: songLike('rock', 140), entryBar: 0 },
    segments: [{ atS: 0, sourceS: 0, rate: 1 }],
  };
  const { mix } = planMix(
    live,
    { deck: 'B', analysis: songLike('house', 100) },
    {
      line: { bar: 8, timeS: timeOfBar(live, 8) },
      taste: {
        ...{ mixes: ['bridge'], reserve: [], cut: 'brakeCut', fade: 'safeFade' },
        band: { seed: 0, routines: [] },
      },
      maxBars: 8,
    },
  );
  const told: { beatS: number; atS: number }[] = [];
  const deck = { strip: { reset() {}, follow() {} }, play() {}, bpm: 0 };
  const mixer = new WebMixer(contextWith({ addModule: async () => {} }), playback);
  Object.assign(mixer, {
    engine: {
      ...{ decks: { A: { ...deck }, B: { ...deck } }, drummer: { play() {} } },
      rack: { pad: { setBeat: (beatS: number, atS: number) => told.push({ beatS, atS }) } },
    },
  });
  mixer.run({ type: 'mix', mix });
  const { beatTimesS, plan } = mix;
  for (let beat = plan.drums!.aloneBeats[0]; beat < plan.beats; beat++) {
    const atS = beatTimesS[beat]!;
    const latest = told.findLast((one) => one.atS <= atS + 1e-9);
    expect(latest?.beatS).toBeCloseTo(beatTimesS[beat + 1]! - atS, 9);
  }
  expect(told.at(-1)).toEqual({ beatS: expect.closeTo(0.6, 9), atS: mix.endS });
});

describe('our own band', () => {
  const plan = (style: string, drums?: object) => ({
    style,
    beats: 0,
    outgoing: {},
    incoming: {},
    drums,
  });
  const mix = (drums?: object) => ({
    type: 'mix',
    mix: {
      ...{ plan: plan(drums ? 'bridge' : 'blend', drums), beatTimesS: [2], endS: 2, outgoing: 'A' },
      incoming: { deck: 'B', trimDb: 0, bpm: 120, segments: [{ atS: 2, sourceS: 0, rate: 1 }] },
    },
  });
  /** With decks that decode nothing, and a server that never answers. */
  async function readyMixer() {
    const read = vi.fn((_file: string) => new Promise<ArrayBuffer>(() => {}));
    const mixer = new WebMixer(contextWith({ addModule: async () => {} }), playback, { read });
    const { bandSounds } = mixer as unknown as { bandSounds: BandSounds };
    const [heldAtLoad, heldAtPlay]: [number[], number[]] = [[], []];
    const deck = () => ({
      ...{ strip: { reset() {}, follow() {} }, play() {}, bpm: 0 },
      load: async (): Promise<void> => void heldAtLoad.push(bandSounds.heldBytes),
    });
    const decks = { A: deck(), B: deck() };
    const engine = {
      decks,
      drummer: { play: () => void heldAtPlay.push(bandSounds.heldBytes) },
      rack: { pad: { setBeat() {} } },
    };
    Object.assign(mixer, { engine, building: Promise.resolve(engine) });
    const run = (command: object) => mixer.run(command as SoundCommand);
    return { mixer, bandSounds, decks, read, run, heldAtLoad, heldAtPlay };
  }
  beforeEach(() => void useFakeAudio());

  it('makes no sounds before somebody asks for them, and none for nobody', async () => {
    const { mixer, bandSounds, read } = await readyMixer();
    expect(bandSounds.heldBytes).toBe(0);
    await mixer.prepareBand([]);
    expect([bandSounds.heldBytes, read.mock.calls.length]).toEqual([0, 0]);
    await mixer.prepareBand(['drumAndBass']);
    expect(bandSounds.heldBytes).toBeGreaterThan(0);
  });

  it('gives its memory back when a mix is sent, and before a song is decoded', async () => {
    const { mixer, bandSounds, run, heldAtLoad, heldAtPlay } = await readyMixer();
    await mixer.prepareBand(['drumAndBass']);
    run(mix({ aloneBeats: [0, 0], hits: [] }));
    // The strokes that are scheduled hold on to their sounds themselves.
    expect(heldAtPlay[0]).toBeGreaterThan(0);
    expect(bandSounds.heldBytes).toBe(0);
    // No band in this mix after all.
    await mixer.prepareBand(['drumAndBass']);
    run(mix());
    expect(bandSounds.heldBytes).toBe(0);
    // Another song takes the place of the one that was ready.
    await mixer.prepareBand(['drumAndBass']);
    await mixer.load('B', file);
    expect(heldAtLoad).toEqual([0]);
    expect(heldAtPlay).toHaveLength(1);
  });

  it('is ready again after a song was decoded, though nobody asks a second time', async () => {
    const { mixer, bandSounds, run } = await readyMixer();
    await mixer.prepareBand(['drumAndBass']);
    const held = bandSounds.heldBytes;
    // One after the other, songs of one genre need the same sounds every time.
    run(mix({ aloneBeats: [0, 0], hits: [] }));
    await mixer.load('A', file);
    await vi.waitFor(() => expect(bandSounds.heldBytes).toBe(held));
  });

  it('gets nothing ready again that is not wanted any more', async () => {
    const { mixer, read } = await readyMixer();
    void mixer.prepareBand(['rock']);
    await mixer.load('A', file);
    void mixer.prepareBand(['jazz']);
    await new Promise((passed) => setTimeout(passed, 50));
    expect(read.mock.calls).toEqual([[KIT_FILES.rock!.file], [KIT_FILES.jazz!.file]]);
  });

  it.each(['A', 'B'] as const)(
    'gets nothing ready again while a song is decoded, though the one on deck %s is done',
    async (done) => {
      const { mixer, bandSounds, decks } = await readyMixer();
      await mixer.prepareBand(['drumAndBass']);
      let decode = () => {};
      decks[done === 'A' ? 'B' : 'A'].load = () => new Promise((decoded) => (decode = decoded));
      const loads = { A: mixer.load('A', file), B: mixer.load('B', file) };
      await loads[done];
      await new Promise((passed) => setTimeout(passed, 50));
      expect(bandSounds.heldBytes).toBe(0);
      decode();
      await Promise.all([loads.A, loads.B]);
      await vi.waitFor(() => expect(bandSounds.heldBytes).toBeGreaterThan(0));
    },
  );
});
