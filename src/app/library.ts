import { MOODS, sortByMood, type Mood } from '../core/mood.ts';
import type { Crate, Track } from '../core/ports.ts';
import type { TrackProfile } from '../core/track.ts';
import type { Wish } from './view.ts';

/** Two playlists can hold the same song, in two files. */
export const songKey = ({ songId, id }: Track): string => songId ?? id;

/** All the songs there are, and which of them the listener wishes for. */
export class Library {
  crates: readonly Crate[] = [];
  wish: Wish;
  /** Every song once, by its key. */
  songs: ReadonlyMap<string, Track> = new Map();
  /** How many songs of each mood there are in the crates that take part. */
  counts: ReadonlyMap<Mood, number> = new Map();
  /** The songs that fit the wish. */
  fitting: readonly Track[] = [];
  /** For tracks that came without a profile, by track id. */
  private readonly learned = new Map<string, TrackProfile>();
  /** The songs of the crates that take part. */
  private present: readonly Track[] = [];
  private moods: ReadonlyMap<Mood, readonly Track[]> = new Map();

  constructor(wish: Wish) {
    this.wish = wish;
  }

  /** Somebody chose the order of the songs, as for the demo. */
  get isInOrder(): boolean {
    return this.crates.length > 0 && this.crates.every(({ keepOrder }) => keepOrder);
  }

  list(crates: readonly Crate[]) {
    this.crates = crates;
    this.gather();
  }

  /** Adds what the analyser found. */
  learn({ id }: Track, profile: TrackProfile) {
    this.learned.set(id, profile);
    this.gather();
  }

  setWish(wish: Wish) {
    const hasSameCrates = wish.leftOut === this.wish.leftOut;
    this.wish = wish;
    if (hasSameCrates) this.select();
    else this.gather();
  }

  private gather() {
    const songs = new Map<string, Track>();
    const add = (track: Track) => {
      const profile = this.profileOf(track);
      songs.set(songKey(track), profile && !track.profile ? { ...track, profile } : track);
    };
    const tracksOf = (isLeftOut: boolean) =>
      this.crates
        .filter(({ id }) => this.wish.leftOut.includes(id) === isLeftOut)
        .flatMap(({ tracks }) => tracks);
    for (const track of tracksOf(false)) {
      const known = songs.get(songKey(track));
      // Of two files with the same song, the one that has been analysed.
      if (!known || (!known.profile && this.profileOf(track))) add(track);
    }
    this.present = [...songs.values()];
    for (const track of tracksOf(true)) if (!songs.has(songKey(track))) add(track);
    this.songs = songs;
    // Songs are compared with each other, so this needs all of them, whatever the listener wishes for.
    this.moods = sortByMood(this.present);
    this.counts = new Map(MOODS.map((mood) => [mood, this.moods.get(mood)?.length ?? 0]));
    this.select();
  }

  private profileOf({ id, profile }: Track): TrackProfile | undefined {
    return profile ?? this.learned.get(id);
  }

  private select() {
    const { moods } = this.wish;
    const chosen = new Set(moods.flatMap((mood) => this.moods.get(mood) ?? []));
    this.fitting = moods.length ? this.present.filter((song) => chosen.has(song)) : this.present;
  }
}
