/** The note without its octave: 0 is C and 11 is B. */
export const pitchClass = (note: number): number => ((note % 12) + 12) % 12;

/** Frequency of a note as MIDI numbers them. 69 is A4, 440 Hz. */
export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** The note of a frequency, with parts of a semitone. */
export const hzToMidi = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
