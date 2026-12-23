import type { Crate, Track } from '../core/ports.ts';
import { orderForMixing } from '../core/set-order.ts';
import type { TrackProfile } from '../core/track.ts';

/** A track taken from the queue, with what is needed to put it back. */
export interface Turn {
  readonly track: Track;
  readonly tapped: boolean;
  /** The track that was taken before this one. */
  readonly after: Track | null;
}

/**
 * What plays next: tapped tracks in tap order, then what is left of the crate, then the crate again.
 * Files that failed are skipped. No track follows itself unless it is tapped or nothing else is left.
 */
export class Queue {
  private readonly tapped: Track[] = [];
  private readonly failed = new Set<string>();
  /** Ids of this round, from every crate that was open in it. */
  private readonly played = new Set<string>();
  private original: readonly Track[] = [];
  private ordered: readonly Track[] = [];
  private mixOrder = false;
  /** Taken last, so whatever is taken next is heard right after it. */
  private latest: Track | null = null;
  /** The next take puts the crate in order again, now that there is more to go by. */
  private isStale = false;

  /** The crate in playing order. */
  get tracks(): readonly Track[] {
    return this.ordered;
  }

  get inMixOrder(): boolean {
    return this.mixOrder;
  }

  /** Changes to another crate. What was played stays played, so that coming back does not start it again. */
  open({ tracks, keepOrder }: Pick<Crate, 'tracks' | 'keepOrder'>, playing?: Track) {
    this.original = tracks;
    for (const track of [playing, this.latest]) if (track) this.played.add(track.id);
    this.setMixOrder(!keepOrder);
  }

  /**
   * Takes over new contents of the open crate. What was played in this round stays played. In mix order
   * new songs wait at the end until the next one is taken: the list must not jump while somebody reads it.
   */
  update(tracks: readonly Track[]) {
    this.original = tracks;
    this.isStale = true;
    const now = new Map(tracks.map((track) => [track.id, track]));
    this.latest &&= now.get(this.latest.id) ?? this.latest;
    if (!this.mixOrder) {
      this.ordered = tracks;
      return;
    }
    const kept = this.ordered.flatMap(({ id }) => now.get(id) ?? []);
    for (const { id } of kept) now.delete(id);
    this.ordered = [...kept, ...now.values()];
  }

  /** Adds what the analyser found, so that the track can be put in order. */
  learn(id: string, profile: TrackProfile) {
    this.isStale = true;
    const teach = (track: Track) => (track.id === id ? { ...track, profile } : track);
    this.original = this.original.map(teach);
    this.ordered = this.ordered.map(teach);
    this.latest &&= teach(this.latest);
  }

  /** Orders the crate so that neighbours mix well, or goes back to its own order. */
  setMixOrder(on: boolean) {
    this.mixOrder = on;
    this.ordered = this.original;
    this.arrange();
  }

  /** A second tap on a track that waits already changes nothing. */
  tap(track: Track) {
    // A tap is a wish to try again.
    this.failed.delete(track.id);
    if (!this.tapped.some(({ id }) => id === track.id)) this.tapped.push(track);
  }

  /** The next playable track, or null when there is none. */
  take(): Turn | null {
    // The very first one was on the screen before the set began, so it stays the first.
    if (this.isStale && this.latest) this.arrange();
    const tapped = this.tapped.shift();
    const track = tapped ?? this.nextInCrate() ?? this.firstOfNextRound();
    if (!track) return null;
    const after = this.latest;
    this.played.add(track.id);
    this.latest = track;
    if (tapped) this.isStale = true;
    return { track, tapped: tapped !== undefined, after };
  }

  /** Undoes the last `take`. */
  putBack({ track, tapped, after }: Turn) {
    this.played.delete(track.id);
    this.latest = after;
    if (tapped) this.tapped.unshift(track);
  }

  /** The last track taken will not play, so nobody hears it. */
  markFailed({ track, after }: Turn) {
    this.failed.add(track.id);
    this.latest = after;
    this.isStale = true;
  }

  /** Puts what is left in the order that mixes best after the latest track. What was played stays put. */
  private arrange() {
    this.isStale = false;
    if (!this.mixOrder) return;
    const isPlayed = ({ id }: Track) => this.played.has(id);
    // At the start of a round the latest track is left as well, and nothing is closer to it than itself.
    const isLatest = ({ id }: Track) => id === this.latest?.id;
    const left = this.original.filter((track) => !isPlayed(track));
    this.ordered = [
      ...this.ordered.filter(isPlayed),
      ...orderForMixing(
        left.filter((track) => !isLatest(track)),
        this.latest?.profile,
      ),
      ...left.filter(isLatest),
    ];
  }

  private nextInCrate(): Track | undefined {
    const isLeft = ({ id }: Track) => !this.played.has(id) && !this.failed.has(id);
    const next = this.ordered.find(isLeft);
    if (!next || next.id !== this.latest?.id) return next;
    // It was the last one before this round, so its turn is over.
    this.played.add(next.id);
    return this.ordered.find(isLeft);
  }

  private firstOfNextRound(): Track | undefined {
    this.played.clear();
    this.arrange();
    // A crate of one mixes into itself.
    return this.nextInCrate() ?? this.ordered.find(({ id }) => !this.failed.has(id));
  }
}
