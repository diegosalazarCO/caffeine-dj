import type { Track } from '../core/ports.ts';
import { chooseNext, mixesWell } from '../core/set-order.ts';
import { songKey } from './library.ts';

/** More than an hour. New songs wait behind it. */
const PLANNED = 20;
/** For so many songs an artist is not heard again, if there is a choice. */
const ARTIST_REST = 8;

/** A track taken from the queue, with what is needed to put it back. */
export interface Turn {
  readonly track: Track;
  readonly tapped: boolean;
  /** The round in which it was taken before this. */
  readonly before: number;
}

/**
 * What plays next: tapped tracks in tap order, then a plan. No song comes twice until all others that fit
 * have been heard, and none follows itself unless it is tapped or nothing else is left. Files that failed
 * are skipped.
 */
export class Queue {
  private readonly random: () => number;
  private readonly failed = new Set<string>();
  /** The round in which each song was taken last. */
  private readonly rounds = new Map<string, number>();
  private round = 0;
  private tapped: readonly Track[] = [];
  private plan: readonly Track[] = [];
  private pool: readonly Track[] = [];
  private inOrder = false;
  /** The latest is at the end. Whatever is taken next is heard right after it. */
  private taken: readonly Track[] = [];
  private listed: readonly Track[] | null = null;

  constructor(random: () => number = () => 0) {
    this.random = random;
  }

  /** The songs to choose from. */
  get songs(): readonly Track[] {
    return this.pool;
  }

  /** Tapped tracks and the plan. */
  get coming(): readonly Track[] {
    return (this.listed ??= [...this.tapped, ...this.plan]);
  }

  /** Changes to other songs. `inOrder` keeps the order they are in. */
  open(songs: readonly Track[], inOrder: boolean) {
    this.pool = songs;
    this.inOrder = inOrder;
    this.plan = [];
    this.extendPlan();
  }

  /**
   * Takes over new contents. The plan stays, because somebody may be reading it: it only loses songs that
   * are not in `existing` any more.
   */
  update(songs: readonly Track[], existing: ReadonlyMap<string, Track>) {
    this.pool = songs;
    this.plan = this.plan.flatMap((track) => existing.get(songKey(track)) ?? []);
    this.taken = this.taken.map((track) => existing.get(songKey(track)) ?? track);
    this.extendPlan();
  }

  /** A second tap on a track that waits already changes nothing. */
  tap(track: Track) {
    const isSame = (other: Track) => songKey(other) === songKey(track);
    // A tap is a wish to try again.
    this.failed.delete(songKey(track));
    if (this.tapped.some(isSame)) return;
    this.tapped = [...this.tapped, track];
    this.plan = this.plan.filter((other) => !isSame(other));
    this.extendPlan();
  }

  /** The next playable track, or null when there is none. */
  take(): Turn | null {
    // By now more may be known about the songs than when they were planned.
    this.repairPlan();
    const [tapped, ...later] = this.tapped;
    // Without a plan, the latest song is the only one.
    const track = tapped ?? this.plan[0] ?? this.pool.find((song) => !this.hasFailed(song));
    if (!track) return null;
    if (tapped) this.tapped = later;
    else this.plan = this.plan.slice(1);
    const before = this.roundOf(track);
    if (before === this.round) this.round++;
    this.rounds.set(songKey(track), this.round);
    this.taken = [...this.taken, track].slice(-ARTIST_REST);
    this.repairPlan();
    this.extendPlan();
    return { track, tapped: tapped !== undefined, before };
  }

  /** Undoes the last `take`. */
  putBack({ track, tapped, before }: Turn) {
    this.rounds.set(songKey(track), before);
    this.taken = this.taken.slice(0, -1);
    if (tapped) this.tapped = [track, ...this.tapped];
    else this.plan = [track, ...this.plan];
    this.listed = null;
  }

  /** The last track taken will not play, so nobody hears it. */
  markFailed({ track }: Turn) {
    this.failed.add(songKey(track));
    this.taken = this.taken.slice(0, -1);
    this.repairPlan();
    this.extendPlan();
  }

  private readonly roundOf = (track: Track) => this.rounds.get(songKey(track)) ?? 0;
  private readonly hasFailed = (track: Track) => this.failed.has(songKey(track));

  /**
   * After a tap, a broken file or a song that vanished, the first planned song may not go with the latest
   * one. Then the plan begins where it does, and what was before that comes after the rest.
   */
  private repairPlan() {
    const [first] = this.plan;
    const latest = this.taken.at(-1)?.profile;
    if (this.inOrder || this.tapped.length || !first || !latest) return;
    if (mixesWell(latest, first.profile)) return;
    // Songs that begin another round wait for this one to end.
    const end = this.plan.findIndex((track) => this.roundOf(track) !== this.roundOf(first));
    const current = end < 0 ? this.plan : this.plan.slice(0, end);
    const start = current.findIndex(({ profile }) => mixesWell(latest, profile));
    if (start < 0) return;
    const later = this.plan.slice(current.length);
    this.plan = [...current.slice(start), ...current.slice(0, start), ...later];
    this.listed = null;
  }

  private extendPlan(): void {
    this.listed = null;
    const near = new Set([...this.plan, ...this.tapped, ...this.taken.slice(-1)].map(songKey));
    let free = this.pool.filter((song) => !near.has(songKey(song)) && !this.hasFailed(song));
    // A new song comes before one that would be heard again.
    const first = this.firstRoundOf(free);
    if (this.plan.some((track) => this.roundOf(track) > first)) {
      this.plan = this.plan.filter((track) => this.roundOf(track) <= first);
      return this.extendPlan();
    }
    while (free.length && this.plan.length < PLANNED) {
      const round = this.firstRoundOf(free);
      const left = free.filter((song) => this.roundOf(song) === round);
      free = free.filter((song) => this.roundOf(song) !== round);
      while (left.length && this.plan.length < PLANNED)
        this.plan = [...this.plan, ...left.splice(this.choose(left), 1)];
    }
  }

  private firstRoundOf(songs: readonly Track[]): number {
    return songs.reduce((first, song) => Math.min(first, this.roundOf(song)), Infinity);
  }

  private choose(songs: readonly Track[]): number {
    if (this.inOrder) return 0;
    const before = [...this.taken, ...this.plan].slice(-ARTIST_REST);
    const artists = new Set(before.map(({ artist }) => artist));
    return chooseNext(songs, {
      after: before.at(-1)?.profile,
      isTooSoon: ({ artist }) => artist !== undefined && artists.has(artist),
      random: this.random,
    });
  }
}
