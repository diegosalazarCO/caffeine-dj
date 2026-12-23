import type { Crate, Track } from '../core/ports.ts';
import { orderForMixing } from '../core/set-order.ts';
import type { TrackAnalysis } from '../core/track.ts';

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
  /** Ids of this round through the crate. */
  private readonly played = new Set<string>();
  private original: readonly Track[] = [];
  private ordered: readonly Track[] = [];
  private mixOrder = false;
  /** Taken last, so whatever is taken next is heard right after it. */
  private latest: Track | null = null;

  /** The crate in playing order. */
  get tracks(): readonly Track[] {
    return this.ordered;
  }

  get inMixOrder(): boolean {
    return this.mixOrder;
  }

  /** Changes to another crate. A track that is playing already does not come again at once. */
  open({ tracks, keepOrder }: Pick<Crate, 'tracks' | 'keepOrder'>, playing?: Track) {
    this.original = tracks;
    this.played.clear();
    for (const track of [playing, this.latest]) if (track) this.played.add(track.id);
    this.setMixOrder(!keepOrder);
  }

  /** Takes over new contents of the open crate. What was played in this round stays played. */
  update(tracks: readonly Track[]) {
    this.original = tracks;
    this.setMixOrder(this.mixOrder);
  }

  /** Adds what the analyser found, so that the next round can put the track in order. */
  learn(id: string, analysis: TrackAnalysis) {
    const teach = (track: Track) => (track.id === id ? { ...track, analysis } : track);
    this.original = this.original.map(teach);
    this.ordered = this.ordered.map(teach);
    this.latest &&= teach(this.latest);
  }

  /** Orders what is left of the crate so that neighbours mix well, or goes back to its own order. */
  setMixOrder(on: boolean) {
    this.mixOrder = on;
    const isPlayed = ({ id }: Track) => this.played.has(id);
    // At the start of a round the latest track is left as well, and nothing is closer to it than itself.
    const isLatest = ({ id }: Track) => id === this.latest?.id;
    const left = this.original.filter((track) => !isPlayed(track));
    this.ordered = on
      ? [
          ...this.original.filter(isPlayed),
          ...orderForMixing(
            left.filter((track) => !isLatest(track)),
            this.latest?.analysis,
          ),
          ...left.filter(isLatest),
        ]
      : this.original;
  }

  /** A second tap on a track that waits already changes nothing. */
  tap(track: Track) {
    // A tap is a wish to try again.
    this.failed.delete(track.id);
    if (!this.tapped.some(({ id }) => id === track.id)) this.tapped.push(track);
  }

  /** The next playable track, or null when there is none. */
  take(): Turn | null {
    const tapped = this.tapped.shift();
    const track = tapped ?? this.nextInCrate() ?? this.firstOfNextRound();
    if (!track) return null;
    const after = this.latest;
    this.played.add(track.id);
    this.latest = track;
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
    // By now tracks that came without an analysis have one.
    if (this.mixOrder) this.setMixOrder(true);
    // A crate of one mixes into itself.
    return this.nextInCrate() ?? this.ordered.find(({ id }) => !this.failed.has(id));
  }
}
