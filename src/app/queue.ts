import type { Crate, Track } from '../core/ports.ts';
import { orderForMixing } from '../core/set-order.ts';

/** A track taken from the queue, with what is needed to put it back. */
export interface Turn {
  readonly track: Track;
  readonly tapped: boolean;
}

/**
 * What plays next: tapped tracks in tap order, then what is left of the crate, then the crate again.
 * Files that failed are skipped.
 */
export class Queue {
  private readonly tapped: Track[] = [];
  private readonly failed = new Set<string>();
  /** Ids of this round through the crate. */
  private readonly played = new Set<string>();
  private original: readonly Track[] = [];
  private ordered: readonly Track[] = [];
  private mixOrder = false;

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
    if (playing) this.played.add(playing.id);
    this.setMixOrder(!keepOrder, playing);
  }

  /** Orders what is left of the crate so that neighbours mix well, or goes back to its own order. */
  setMixOrder(on: boolean, playing?: Track) {
    this.mixOrder = on;
    const isPlayed = ({ id }: Track) => this.played.has(id);
    const left = this.original.filter((track) => !isPlayed(track));
    this.ordered = on
      ? [...this.original.filter(isPlayed), ...orderForMixing(left, playing?.analysis)]
      : this.original;
  }

  tap(track: Track) {
    // A tap is a wish to try again.
    this.failed.delete(track.id);
    this.tapped.push(track);
  }

  /** The next playable track, or null when there is none. */
  take(): Turn | null {
    const tapped = this.tapped.shift();
    let track = tapped ?? this.nextInCrate();
    if (!track) {
      this.played.clear();
      track = this.nextInCrate();
    }
    if (!track) return null;
    this.played.add(track.id);
    return { track, tapped: tapped !== undefined };
  }

  /** Undoes the last `take`. */
  putBack({ track, tapped }: Turn) {
    this.played.delete(track.id);
    if (tapped) this.tapped.unshift(track);
  }

  markFailed(track: Track) {
    this.failed.add(track.id);
  }

  private nextInCrate(): Track | undefined {
    return this.ordered.find(({ id }) => !this.played.has(id) && !this.failed.has(id));
  }
}
