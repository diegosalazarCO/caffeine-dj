// As many songs as the owner wants to have, and what a phone has to do with them.
import { beforeAll, describe, expect, it } from 'vitest';
import { FakeMixer } from '../core/fake-mixer.ts';
import { seededRandom, steadyTrack } from '../core/fake-tracks.ts';
import { MOODS } from '../core/mood.ts';
import type { Crate, Track } from '../core/ports.ts';
import { profileOf } from '../core/profile.ts';
import { Session } from './session.ts';
import { SECTION, toggledSection } from '../core/wish.ts';

// The core may not look at a clock, but its test may.
declare const performance: { now(): number };

const SONGS = 5000;
const CRATES = 25;
/** The goal is 50 ms. A busy machine in CI must not fail, but sorting every song for every other must. */
const PATIENCE_MS = 400;

const random = seededRandom(5);
const WORDS = 'amor noche fuego love night dance déjà black river luna heart deep ghost'.split(' ');
const word = () => WORDS[Math.floor(random() * WORDS.length)]!;
const songs: readonly Track[] = Array.from({ length: SONGS }, (_, i) => ({
  id: `Crate ${i % CRATES}/${i}.m4a`,
  songId: `song ${i}`,
  title: `${word()} ${word()} ${i}`,
  artist: `${word()} ${i % 700}`,
  profile: profileOf(
    steadyTrack(70 + 110 * random(), {
      integratedLufs: -5 - 12 * random(),
      key: {
        camelot: `${1 + Math.floor(random() * 12)}${random() < 0.5 ? 'A' : 'B'}`,
        confidence: random(),
      },
    }),
  ),
}));
/** Every answer of the Mac is a new copy. */
const cratesWith = (count: number): Crate[] =>
  Array.from({ length: CRATES }, (_, crate) => ({
    id: `Crate ${crate}`,
    name: `${crate % 5 ? '' : SECTION.prefix}Crate ${crate}`,
    keepOrder: false,
    tracks: JSON.parse(
      JSON.stringify(songs.slice(0, count).filter((_, i) => i % CRATES === crate)),
    ),
  }));

let answers: Crate[][];
let session: Session;

/** The middle one of several times, so that a hiccup of the machine does not count. */
async function medianMs(times: number, work: (time: number) => unknown): Promise<number> {
  const tookMs: number[] = [];
  for (let time = 0; time < times; time++) {
    const startMs = performance.now();
    await work(time);
    tookMs.push(performance.now() - startMs);
  }
  return tookMs.sort((a, b) => a - b)[Math.floor(times / 2)]!;
}

beforeAll(async () => {
  answers = [4990, 4992, 4994, 4996, 4998, SONGS].map(cratesWith);
  session = new Session(
    {
      mixer: new FakeMixer(),
      source: {
        crates: async () => (answers.length > 1 ? answers.shift()! : answers[0]!),
        read: async () => ({ audio: new ArrayBuffer(4), analysis: steadyTrack(120) }),
      },
      analyser: { analyse: () => Promise.reject(new Error('the Mac has it all')) },
    },
    { random },
  );
  session.subscribe(() => {});
  await session.refresh();
});

describe(`with ${SONGS} songs`, () => {
  it('takes over new songs in no time', async () => {
    expect(await medianMs(5, () => session.refresh())).toBeLessThan(PATIENCE_MS);
    expect(session.view().songs).toBe(SONGS);
  });

  it('follows a new wish in no time', async () => {
    const moods = await medianMs(5, (time) => session.setWish({ moods: [MOODS[time]!] }));
    const everything = await medianMs(5, (time) =>
      session.setWish({ moods: time % 2 ? [MOODS[0]!] : [] }),
    );
    const leftOut = await medianMs(5, (time) => session.setWish({ leftOut: [`Crate ${time}`] }));
    const section = await medianMs(4, () => session.setWish(toggledSection(session.view().wish)));
    for (const tookMs of [moods, everything, leftOut, section])
      expect(tookMs).toBeLessThan(PATIENCE_MS);
    expect(session.view().songs).toBe(SONGS - SONGS / CRATES);
  });

  it('searches in no time', async () => {
    const texts = ['a', 'deja', 'night 700', 'love', 'nothing like it'];
    const tookMs = await medianMs(5, (time) => session.search(texts[time]!));
    expect(tookMs).toBeLessThan(PATIENCE_MS);
    expect(session.search('deja')).toHaveLength(50);
  });

  it('describes itself ten times a second without copying the library', async () => {
    const { tracks, crates } = session.view();
    const tookMs = await medianMs(3, () => {
      for (let time = 0; time < 100; time++) session.view();
    });
    expect(tookMs).toBeLessThan(PATIENCE_MS);
    expect(session.view().tracks).toBe(tracks);
    expect(session.view().crates).toBe(crates);
  });
});
