import { expect, it } from 'vitest';
import { steadyTrack } from './fake-tracks.ts';
import { trimDb } from './loudness.ts';

it.each([
  ['turns a loud master down', -8, -0.5, -6],
  ['turns a quiet one up', -18, -10, 4],
  ['never adds more than 6 dB', -30, -20, 6],
  ['never takes more than 12 dB for loudness', 0, -20, -12],
  ['keeps peaks 1 dB under full scale', -18, -3, 2],
])('%s', (_, integratedLufs, samplePeakDb, expected) => {
  expect(trimDb(steadyTrack(120, { integratedLufs, samplePeakDb }))).toBe(expected);
});
