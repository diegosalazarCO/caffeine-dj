import type { Track } from '../core/ports.ts';
import type { Choice } from '../core/set-order.ts';
import { artistsIn } from './names.ts';

/** For so many songs an artist is not heard again. */
export const LONGEST_REST = 8;
/** Of the songs between two by the same artist if all were spread evenly. The rest is left to chance. */
const RESTED_SHARE = 0.75;

/**
 * Keeps the songs of an artist apart. One who made a tenth of the songs that are left has to come every ten
 * songs, or the last ones would all be by the same few artists.
 */
export class ArtistSpread {
  /** The names in each artist field. They are looked at over and over. */
  private readonly names = new Map<string, readonly string[]>();
  private readonly counts = new Map<string, number>();
  private songs = 0;

  /** Begins to choose among these songs. */
  begin(songs: readonly Track[]) {
    this.counts.clear();
    this.songs = 0;
    for (const song of songs) this.add(song, 1);
  }

  /** One of the songs has been chosen. */
  drop(song: Track) {
    this.add(song, -1);
  }

  /** What speaks for a song after these, of which the last one comes right before it. */
  after(before: readonly Track[]): Pick<Choice<Track>, 'restOf' | 'chanceOf'> {
    const since = new Map<string, number>();
    for (const [i, song] of before.entries())
      for (const name of this.namesOf(song)) since.set(name, before.length - 1 - i);
    return {
      restOf: (song) =>
        this.namesOf(song).reduce((least, name) => {
          const songsSince = since.get(name);
          const { rest } = this.paceOf(name);
          return songsSince === undefined || songsSince >= rest
            ? least
            : Math.min(least, songsSince / rest);
        }, 1),
      chanceOf: (song) =>
        this.namesOf(song).reduce((most, name) => {
          const { every, rest } = this.paceOf(name);
          return Math.max(most, every / (every - rest));
        }, 1),
    };
  }

  /** How many songs from one by this artist to the next, and how many of them have to pass at least. */
  private paceOf(name: string) {
    const every = this.songs / (this.counts.get(name) ?? 1);
    return { every, rest: Math.min(LONGEST_REST, Math.floor(RESTED_SHARE * every)) };
  }

  private add(song: Track, count: 1 | -1) {
    this.songs += count;
    for (const name of this.namesOf(song))
      this.counts.set(name, (this.counts.get(name) ?? 0) + count);
  }

  private namesOf({ artist = '' }: Track): readonly string[] {
    const known = this.names.get(artist);
    if (known) return known;
    const names = artistsIn(artist);
    this.names.set(artist, names);
    return names;
  }
}
