import { expect, it } from 'vitest';
import { hzToMidi, midiToHz, pitchClass } from './pitch.ts';

it('knows a note in every octave, also below the first C', () => {
  expect([0, 11, 12, 69, -1].map(pitchClass)).toEqual([0, 11, 0, 9, 11]);
});

it('gives the pitch of a note', () => {
  expect([69, 57, 28].map((midi) => Math.round(midiToHz(midi) * 10) / 10)).toEqual([
    440, 220, 41.2,
  ]);
});

it('gives the note of a pitch, with parts of a semitone', () => {
  expect([440, 220].map(hzToMidi)).toEqual([69, 57]);
  expect(hzToMidi(450)).toBeCloseTo(69.389, 3);
  for (const midi of [28, 60.5, 93]) expect(hzToMidi(midiToHz(midi))).toBeCloseTo(midi, 9);
});
