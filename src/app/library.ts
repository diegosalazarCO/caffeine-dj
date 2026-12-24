import { CHOSEN_SET, MOODS, sortByMood, type Mood } from '../core/mood.ts';
import type { Crate, Track } from '../core/ports.ts';
import type { TrackProfile } from '../core/profile.ts';
import { cratesFor, isRemix, moodsOf, toggledSection, wishFor, type Wish } from '../core/wish.ts';
import { nameOf } from '../core/lib/names.ts';
import { isSame } from '../core/lib/same.ts';
import type { SectionView } from './view.ts';

/** Which song it is. In a track from the library, all versions of a song have the same `songId`. */
export const songKey = ({ songId, id }: Track): string => songId ?? id;

interface File {
  readonly crateId: string;
  /** The video it came from. Two playlists can hold the same one, in two files. */
  readonly video: string;
  readonly track: Track;
}

/** All the songs there are, and which of them the listener wishes for. */
export class Library {
  crates: readonly Crate[] = [];
  wish: Wish;
  /** How many songs of each mood there are in the crates that take part. */
  counts: ReadonlyMap<Mood, number> = new Map();
  /** The songs that fit the wish. */
  fitting: readonly Track[] = [];
  /** Every song of the crates that take part. Those that fit the wish come first. */
  sorted: readonly Track[] = [];
  /** One file of every video in any crate. A song can have several. */
  versions: readonly Track[] = [];
  private files: readonly File[] = [];
  /** Ids of the tracks that are parts of remixes. */
  private parts: ReadonlySet<string> = new Set();
  private sectionSongs = 0;
  private readonly songIds = new Map<string, string>();
  /** For tracks that came without a profile, by track id. */
  private readonly learned = new Map<string, TrackProfile>();
  private byId: ReadonlyMap<string, Track> = new Map();
  /** One file of every song in the crates that take part, by song. */
  private present: ReadonlyMap<string, Track> = new Map();
  private moods: ReadonlyMap<Mood, readonly Track[]> = new Map();

  constructor(wish: Wish) {
    this.wish = wish;
  }

  /** Somebody chose the songs and their order, as for the demo. */
  get isInOrder(): boolean {
    const { crates } = this;
    return crates.length > 0 && crates.every((crate) => crate.keepOrder && !isRemix(crate));
  }

  /** The order was made for all of the songs. Between those of one mood it would leave gaps. */
  get keepsOrder(): boolean {
    const crates = cratesFor(this.crates, this.wish);
    return crates.length > 0 && crates.every(({ keepOrder }) => keepOrder) && !this.moodsNow.length;
  }

  private get moodsNow(): readonly Mood[] {
    return moodsOf(this.wish);
  }

  /** Before the first listing it is as it was the last time. */
  get section(): SectionView | null {
    const { section } = this.wish;
    return section ? { on: section.on, songs: this.sectionSongs } : null;
  }

  fits(track: Track): boolean {
    return this.fitting.some((song) => songKey(song) === songKey(track));
  }

  /** Every song of the crates that take part, whatever its mood. */
  get takingPart(): readonly Track[] {
    return [...this.present.values()];
  }

  isPart({ id }: Track): boolean {
    return this.parts.has(id);
  }

  list(crates: readonly Crate[]) {
    this.crates = crates;
    this.parts = new Set(
      crates.filter(isRemix).flatMap(({ tracks }) => tracks.map(({ id }) => id)),
    );
    this.wish = wishFor(crates, this.wish);
    this.files = crates.flatMap(({ id: crateId, tracks }) =>
      tracks.map((track) => ({ crateId, video: songKey(track), track: this.identified(track) })),
    );
    this.gather();
  }

  /** A track as it is now, or the same song in another file. Undefined when that has vanished as well. */
  find(track: Track): Track | undefined {
    return this.byId.get(track.id) ?? this.present.get(songKey(track));
  }

  /** Adds what the analyser found. */
  learn({ id }: Track, profile: TrackProfile) {
    this.learned.set(id, profile);
    this.gather();
  }

  setWish(wish: Wish) {
    const { leftOut, section, remixer } = this.wish;
    const hasSameCrates =
      wish.leftOut === leftOut && wish.section?.on === section?.on && isSame(wish.remixer, remixer);
    this.wish = wish;
    if (hasSameCrates) this.select();
    else this.gather();
  }

  /** Gives all versions of a song the id of the one that came first, for as long as the page is open. */
  private identified(track: Track): Track {
    const [video, name] = [songKey(track), nameOf(track)];
    const songId = (name && this.songIds.get(name)) || this.songIds.get(video) || video;
    this.songIds.set(video, songId);
    if (name) this.songIds.set(name, songId);
    return songId === video ? track : { ...track, songId };
  }

  private gather() {
    const { wish } = this;
    const idsOf = (crates: readonly Crate[]) => new Set(crates.map(({ id }) => id));
    const wanted = idsOf(cratesFor(this.crates, wish));
    const { remixer: _, ...songWish } = wish;
    const special = idsOf(
      cratesFor(this.crates, songWish.section?.on ? songWish : toggledSection(songWish)),
    );
    const inSection = new Set<string>();
    const byId = new Map<string, Track>();
    const versions = new Map<string, Track>();
    const present = new Map<string, Track>();
    // Of several files, the first that has been analysed.
    const add = (tracks: Map<string, Track>, key: string, track: Track) => {
      const known = tracks.get(key);
      if (!known || (!known.profile && track.profile)) tracks.set(key, track);
    };
    for (const { crateId, video, track } of this.files) {
      const learned = track.profile ? undefined : this.learned.get(track.id);
      const file = learned ? { ...track, profile: learned } : track;
      byId.set(file.id, file);
      add(versions, video, file);
      if (wanted.has(crateId)) add(present, songKey(file), file);
      if (special.has(crateId)) inSection.add(songKey(file));
    }
    this.byId = byId;
    this.versions = [...versions.values()];
    this.present = present;
    this.sectionSongs = inSection.size;
    // Songs are compared with each other, so this needs all that take part, in whatever mood. While the section is on,
    // that is its songs alone: beside a library of rock, nearly all of them would be for a party.
    this.moods = sortByMood(this.takingPart, this.isInOrder ? CHOSEN_SET : undefined);
    this.counts = new Map(MOODS.map((mood) => [mood, this.moods.get(mood)?.length ?? 0]));
    this.select();
  }

  private select() {
    const moods = this.moodsNow;
    const songs = this.takingPart;
    const chosen = new Set(moods.flatMap((mood) => this.moods.get(mood) ?? []));
    this.fitting = moods.length ? songs.filter((song) => chosen.has(song)) : songs;
    const others = moods.length ? songs.filter((song) => !chosen.has(song)) : [];
    this.sorted = [...this.fitting, ...others];
  }
}
