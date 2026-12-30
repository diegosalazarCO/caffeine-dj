// What the analyser makes of a made-up song, and how far its beats are from the true ones. Only tests import this.
import { analyseMusic, type MusicFacts } from '../analysis.ts';
import { sourceAtBeat } from '../grid.ts';
import { renderSong, STYLES, type FakeSong, type Style } from './fake-songs.ts';

export type StyleName = keyof typeof STYLES;

/** A song in A minor of this style with these beats, as the analyser hears it. */
export function analyse(
  style: StyleName,
  beatsS: readonly number[],
  song: Partial<FakeSong> = {},
): MusicFacts {
  const { beatsPerBar = 4 }: Style = STYLES[style];
  const sections = [{ bars: (beatsS.length - 1) / beatsPerBar }];
  return analyseMusic(
    renderSong({ style: STYLES[style], beatsS, sections, tonic: 9, minor: true, ...song }),
  );
}

/** Seconds from every found beat to the nearest true one. */
export function errorsS({ grid, musicEndS }: MusicFacts, beatsS: readonly number[]): number[] {
  const errors: number[] = [];
  for (let beat = 0, near = 0; sourceAtBeat(grid, beat) < musicEndS - 1; beat++) {
    const atS = sourceAtBeat(grid, beat);
    if (atS < beatsS[0]! - 0.1) continue;
    while (Math.abs(beatsS[near + 1]! - atS) < Math.abs(beatsS[near]! - atS)) near++;
    errors.push(Math.abs(atS - beatsS[near]!));
  }
  return errors;
}
