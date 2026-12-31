// The analyser on made-up songs that people play, whose tempo wanders.
import { describe, expect, it } from 'vitest';
import { steadyBeats, STYLES, type Style } from './analysis/fake-songs.ts';
import { analyse, errorsS, type StyleName } from './analysis/heard-songs.ts';
import { playedTrack } from './fake-tracks.ts';
import { seededRandom } from './lib/random.ts';
import { quantile } from './lib/stats.ts';
import { hasClearBeat } from './track.ts';

describe('music played by people', () => {
  it.each<[StyleName, number, number]>([
    ['rock', 118, 0.02],
    ['swing', 140, 0.01],
    ['ballad', 77, 0.015],
    ['guitarAndVoice', 96, 0.01],
  ])('maps every beat of %s at about %i BPM', (style, bpm, wander) => {
    const drummer = { wander, looseS: 0.005, bars: Math.round(bpm / 5), firstDownbeatS: 0.9 };
    const beatsS = playedTrack(bpm, seededRandom(bpm), drummer).grid.beatsS!;
    const facts = analyse(style, beatsS);
    const map = facts.grid.beatsS!;
    expect(map[0]).toBe(facts.grid.firstDownbeatS);
    expect(map.every((atS, i) => i === 0 || atS > map[i - 1]!)).toBe(true);
    expect(map.every((atS) => Math.abs(atS * 1000 - Math.round(atS * 1000)) < 1e-6)).toBe(true);
    expect(facts.musicEndS - map.at(-1)!).toBeLessThan(1);
    expect(map.at(-1)).toBeLessThanOrEqual(facts.musicEndS);
    const averageBpm = (60 * (map.length - 1)) / (map.at(-1)! - map[0]!);
    expect(facts.grid.bpm).toBeCloseTo(averageBpm, 9);
    const errors = errorsS(facts, beatsS);
    expect(quantile(errors, 0.5)).toBeLessThan(0.008);
    expect(quantile(errors, 0.9)).toBeLessThan(0.025);
    expect(hasClearBeat(facts)).toBe(true);
  });

  it('hears the click behind a drummer who plays around it', () => {
    const clickS = steadyBeats(118, 48);
    const random = seededRandom(1);
    let lateS = 0;
    const playedS = clickS.map((atS) => {
      lateS = 0.85 * lateS + 0.006 * (2 * random() - 1);
      return atS + lateS;
    });
    const facts = analyse('rock', playedS, { looseS: 0.01 });
    expect(facts.grid).toMatchObject({ bpm: 118 });
    expect(facts.grid.beatsS).toBeUndefined();
    expect(Math.max(...errorsS(facts, clickS))).toBeLessThan(0.012);
  });

  it('doubts a map that slides by half a beat in a break', () => {
    const wandering = playedTrack(120, seededRandom(3), { wander: 0.015, bars: 48 }).grid.beatsS!;
    const sections = [{ bars: 16 }, { bars: 8, drums: false, bass: false }, { bars: 24 }];
    const confidenceWith = (keys: readonly number[]) => {
      const style: Style = { drums: STYLES.rock.drums, bass: [0, 1, 2, 3], keys };
      return analyse('rock', wandering, { style, sections }).grid.confidence;
    };
    expect(confidenceWith([0.5, 1.5, 2.5, 3.5])).toBeLessThan(0.8 * confidenceWith([0, 1, 2, 3]));
  });

  it('trusts a band that ends its song without drums, and leaves before nobody can be sure', () => {
    const drummer = { wander: 0.015, looseS: 0.005, bars: 64 };
    const beatsS = playedTrack(118, seededRandom(3), drummer).grid.beatsS!;
    const sections = [{ bars: 52 }, { bars: 12, drums: false, bass: false, chords: false }];
    const facts = analyse('pop', beatsS, { sections });
    expect(hasClearBeat(facts)).toBe(true);
    expect(facts.cues).toEqual({ mixInBar: 0, mixOutBar: 32, outroBar: 52, clearUntilBar: 48 });
  });

  it('follows a band into a faster second half', () => {
    const slow = steadyBeats(100, 12);
    const beatsS = [...slow, ...steadyBeats(108, 12, { from: slow.at(-1)! }).slice(1)];
    const facts = analyse('motown', beatsS);
    expect(facts.grid.beatsS).toBeDefined();
    expect(quantile(errorsS(facts, beatsS), 0.9)).toBeLessThan(0.02);
  });
});
