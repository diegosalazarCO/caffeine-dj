import { expect, it } from 'vitest';
import { seededRandom, steadyTrack } from './fake-tracks.ts';
import { orderForMixing } from './set-order.ts';
import { matchTempo } from './tempo.ts';
import type { TrackAnalysis } from './track.ts';

const song = (title: string, analysis?: TrackAnalysis) => ({ title, analysis });
const titles = (tracks: { title: string }[]) => tracks.map(({ title }) => title);
const key = (camelot: string) => ({ camelot, confidence: 1 });

it('walks from tempo to tempo, and counts half time as close', () => {
  const crate = [
    song('far', steadyTrack(150)),
    song('slow', steadyTrack(100)),
    song('half', steadyTrack(51)),
    song('close', steadyTrack(104)),
  ];
  expect(titles(orderForMixing(crate, steadyTrack(98)))).toEqual(['slow', 'half', 'close', 'far']);
});

it('puts tempo before key, and key before energy', () => {
  const live = steadyTrack(120, { key: key('8A') });
  const loud = song('loud', steadyTrack(120, { key: key('8A'), integratedLufs: -4 }));
  const sour = song('sour', steadyTrack(120, { key: key('2A') }));
  const far = song('far', steadyTrack(100, { key: key('8A') }));
  expect(titles(orderForMixing([far, sour, loud], live))).toEqual(['loud', 'sour', 'far']);
});

it('leaves tracks without analysis in their order at the end', () => {
  const crate = [song('new 1'), song('known', steadyTrack(120)), song('new 2')];
  expect(titles(orderForMixing(crate))).toEqual(['known', 'new 1', 'new 2']);
});

it('at least doubles the share of neighbours that can overlap in random piles', () => {
  const random = seededRandom(1);
  const share = (tracks: { analysis: TrackAnalysis }[]) =>
    tracks
      .slice(1)
      .filter(({ analysis }, i) => matchTempo(tracks[i]!.analysis.grid.bpm, analysis.grid.bpm))
      .length /
    (tracks.length - 1);
  const piles = Array.from({ length: 50 }, () =>
    Array.from({ length: 20 }, () => ({ analysis: steadyTrack(60 + random() * 120) })),
  );
  const mean = (shares: number[]) => shares.reduce((a, b) => a + b) / shares.length;
  const [before, after] = [
    mean(piles.map(share)),
    mean(piles.map((pile) => share(orderForMixing(pile)))),
  ];
  expect(before).toBeCloseTo(0.31, 1);
  expect(after).toBeGreaterThan(2 * before);
});
