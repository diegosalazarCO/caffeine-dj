// What the analyser says about any song, and about sounds that have no beat at all. Its beats, bars and tempos are in
// `analysis-machine.test.ts` for songs that a machine plays, and in `analysis-people.test.ts` for those of a band.
import { describe, expect, it } from 'vitest';
import { analyseMusic, ANALYSIS_RATE } from './analysis.ts';
import { renderSong, renderSpeech, steadyBeats, STYLES } from './analysis/fake-songs.ts';
import { analyse } from './analysis/heard-songs.ts';
import { seededRandom } from './lib/random.ts';
import { hasClearBeat } from './track.ts';

describe('what has no beat', () => {
  const random = seededRandom(5);
  const lengthS = 30;
  const noise = Float32Array.from({ length: lengthS * ANALYSIS_RATE }, () => 0.2 * random() - 0.1);

  it('admits it for noise, and names no key', () => {
    const facts = analyseMusic(noise);
    expect(hasClearBeat(facts)).toBe(false);
    expect(facts.key).toBeUndefined();
  });

  it('admits it for speech', () => {
    expect(hasClearBeat(analyseMusic(renderSpeech(lengthS, random)))).toBe(false);
  });

  it('admits it for a piano that takes its time', () => {
    const beatsS = [0.5];
    while (beatsS.length < 49) beatsS.push(beatsS.at(-1)! + 0.35 + 0.6 * random());
    expect(hasClearBeat(analyse('pianoAndVoice', beatsS))).toBe(false);
  });

  it.each([0, 1000, 20 * ANALYSIS_RATE])('takes %i samples of silence', (length) => {
    expect(analyseMusic(new Float32Array(length))).toEqual({
      musicEndS: 0,
      grid: { bpm: 120, firstDownbeatS: 0, confidence: 0, beatsPerBar: 4, feel: 'straight' },
    });
  });
});

describe('everything else', () => {
  describe('of a file at another level', () => {
    const wavering = steadyBeats(118, 24).map((atS, i) => atS + 0.1 * Math.sin(i / 14));
    const mono = renderSong({
      ...{ style: STYLES.rock, beatsS: wavering, sections: [{ bars: 24 }] },
      ...{ tonic: 9, minor: true, looseS: 0.005 },
    });
    const atFull = analyseMusic(mono);

    it.each([0.7, 0.25])('answers the same at %d of it', (gain) => {
      expect(analyseMusic(mono.map((sample) => gain * sample))).toEqual(atFull);
    });
  });

  const beatsS = steadyBeats(130, 42, { from: 0.3 });
  const sections = [
    { bars: 2 + 8, drums: false, bass: false, gain: 0.5 },
    { bars: 24 },
    { bars: 8, drums: false, bass: false, gain: 0.3 },
  ];
  const facts = analyse('house', beatsS, { sections, chords: [0, 3, 4, 0], silenceAfterS: 5 });

  it('counts from the first bar that begins a group of four', () => {
    expect(facts.grid.firstDownbeatS).toBeCloseTo(beatsS[2 * 4]!, 2);
  });

  it('marks where the beat comes in, the drop, and where to leave before the end thins out', () => {
    const cues = { mixInBar: 8, dropBar: 8, liftBars: [8], mixOutBar: 24, outroBar: 32 };
    expect(facts.cues).toEqual(cues);
  });

  it('ends the music before the silence', () => {
    expect(facts.musicEndS).toBeGreaterThan(beatsS.at(-1)! - 0.5);
    expect(facts.musicEndS).toBeLessThan(beatsS.at(-1)! + 0.5);
  });

  it('names the key', () => {
    expect(facts.key!.camelot).toBe('8A'); // A minor
    expect(facts.key!.confidence).toBeGreaterThan(0.5);
  });
});
