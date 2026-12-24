import type { Track } from '../core/ports.ts';
import { chooseNext, mixesWell } from '../core/set-order.ts';
import { ArtistSpread, LONGEST_REST } from './artist-spread.ts';
import { songKey } from './library.ts';

/** More than an hour. New songs wait behind it. */
const PLANNED = 20;

/** A track taken from the queue, with what is needed to put it back. */
export interface Turn {
  readonly track: Track;
  readonly tapped: boolean;
  /** When it was taken before this. */
  readonly before: Heard | undefined;
}

interface Heard {
  /** No song is taken twice in a round, unless somebody taps it. */
  readonly round: number;
  /** Counts the songs taken. */
  readonly turn: number;
  readonly tapped: boolean;
}

/**
 * What plays next: tapped tracks in tap order, then a plan. No song comes twice until all others that fit
 * have been heard, and then those come first that were heard longest ago. None follows itself unless it is
 * tapped or nothing else is left. Files that failed are skipped.
 */
export class Queue {
  private readonly random: () => number;
  private readonly failed = new Set<string>();
  /** When each song was taken last. */
  private readonly heard = new Map<string, Heard>();
  /** The song that each planned one was chosen to follow. Only for choices between songs that had been analysed. */
  private readonly chosenFor = new Map<string, string>();
  private round = 0;
  private turn = 0;
  private tapped: readonly Track[] = [];
  private plan: readonly Track[] = [];
  private pool: readonly Track[] = [];
  private inOrder = false;
  /** The latest is at the end. Whatever is taken next is heard right after it. */
  private taken: readonly Track[] = [];
  private listed: readonly Track[] | null = null;
  private readonly artists = new ArtistSpread();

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
   * have vanished. `find` gives a track as it is now.
   */
  update(songs: readonly Track[], find: (track: Track) => Track | undefined) {
    this.pool = songs;
    this.tapped = this.tapped.flatMap((track) => find(track) ?? []);
    const plan = this.plan.flatMap((track) => find(track) ?? []);
    // By now two of them may turn out to be the same song.
    const keys = [...this.tapped, ...plan].map(songKey);
    this.plan = plan.filter((track, i) => keys.indexOf(songKey(track)) === this.tapped.length + i);
    this.taken = this.taken.map((track) => find(track) ?? track);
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
    const before = this.heard.get(songKey(track));
    if (this.roundOf(track) === this.round) this.round++;
    const turn = ++this.turn;
    this.heard.set(songKey(track), { round: this.round, turn, tapped: tapped !== undefined });
    this.taken = [...this.taken, track].slice(-LONGEST_REST);
    this.repairPlan();
    return { track, tapped: tapped !== undefined, before };
  }

  /** Undoes the last `take`. */
  putBack({ track, tapped, before }: Turn) {
    if (before) this.heard.set(songKey(track), before);
    else this.heard.delete(songKey(track));
    this.untake();
    if (tapped) this.tapped = [track, ...this.tapped];
    else this.plan = [track, ...this.plan];
    this.listed = null;
  }

  /** The last track taken will not play. */
  markFailed({ track }: Turn) {
    this.failed.add(songKey(track));
    this.untake();
    this.repairPlan();
  }

  /** Nobody heard the last track taken, so it does not count. */
  private untake() {
    this.taken = this.taken.slice(0, -1);
    this.turn--;
  }

  private readonly roundOf = (track: Track) => this.heard.get(songKey(track))?.round ?? 0;
  private readonly hasFailed = (track: Track) => this.failed.has(songKey(track));

  /**
   * After a tap, a broken file or a song that vanished, the first planned song may not go with the latest
   * one. Then the plan begins where it does, and what was before that comes after the rest. If it goes with
   * none of them but with others, there is a new plan. A song that was chosen for the latest one stays even if it
   * does not go with it: then it is the least bad one.
   */
  private repairPlan() {
    const [first] = this.plan;
    const latest = this.taken.at(-1);
    const fits = ({ profile }: Track) => mixesWell(latest?.profile, profile);
    const isChosen = first && latest && this.chosenFor.get(songKey(first)) === songKey(latest);
    const isInPlace = isChosen || (first && fits(first));
    if (first && latest?.profile && !this.inOrder && !this.tapped.length && !isInPlace) {
      const { plan } = this;
      // Songs that begin another round wait for this one to end.
      const others = plan.findIndex((track) => this.roundOf(track) !== this.roundOf(first));
      const current = others < 0 ? plan : plan.slice(0, others);
      const start = current.findIndex((track) => fits(track) && this.isRested(track, this.turn));
      this.plan = [];
      if (start > 0)
        this.plan = [
          ...plan.slice(start, current.length),
          ...plan.slice(0, start),
          ...plan.slice(current.length),
        ];
      else if (!this.rested(this.leastHeard(this.unplanned())).some(fits)) this.plan = plan;
    }
    this.extendPlan();
  }

  private extendPlan() {
    this.listed = null;
    // Otherwise songs would come back in the order in which they were last heard, and a tap changes that.
    if (this.inOrder) this.plan = [];
    // A new song comes before one that would be heard again.
    const first = this.firstRoundOf(this.unplanned());
    this.plan = this.plan.filter((track) => this.roundOf(track) <= first);
    let free = this.unplanned();
    while (free.length && this.plan.length < PLANNED) {
      const left = this.inOrder ? this.inTurn(this.leastHeard(free)) : this.leastHeard(free);
      const round = this.firstRoundOf(free);
      free = free.filter((song) => this.roundOf(song) !== round);
      this.artists.begin(left);
      while (left.length && this.plan.length < PLANNED) {
        const next = this.choose(this.rested(left));
        left.splice(left.indexOf(next), 1);
        this.plan = [...this.plan, next];
      }
    }
  }

  /** The songs that can still be planned. */
  private unplanned(): Track[] {
    const near = new Set([...this.plan, ...this.tapped, ...this.taken.slice(-1)].map(songKey));
    return this.pool.filter((song) => !near.has(songKey(song)) && !this.hasFailed(song));
  }

  private leastHeard(songs: readonly Track[]): Track[] {
    const round = this.firstRoundOf(songs);
    return songs.filter((song) => this.roundOf(song) === round);
  }

  /** Without the songs that were heard a short while ago, if there are others. */
  private rested(songs: readonly Track[]): readonly Track[] {
    if (this.inOrder || !songs.length || !this.roundOf(songs[0]!)) return songs;
    const rested = songs.filter((song) => this.isRested(song, this.turnAfterPlan));
    return rested.length ? rested : songs;
  }

  /** Whether half of the songs will have been heard since this one, after so many turns. */
  private isRested(song: Track, turn: number): boolean {
    const heard = this.heard.get(songKey(song));
    return !heard || turn - heard.turn >= Math.floor(this.pool.length / 2);
  }

  /** The turn of the last song that is planned. */
  private get turnAfterPlan(): number {
    return this.turn + this.tapped.length + this.plan.length;
  }

  private firstRoundOf(songs: readonly Track[]): number {
    return songs.reduce((first, song) => Math.min(first, this.roundOf(song)), Infinity);
  }

  /**
   * What is left of a round in the chosen order. It goes on after the latest song that nobody tapped, because by now
   * there may be others before that one. A new round begins with the first song.
   */
  private inTurn(left: Track[]): Track[] {
    const own = [...this.heard].filter(([, { tapped }]) => !tapped);
    if (!own.length || !left.length) return left;
    const [key, { round }] = own.reduce((a, b) => (b[1].turn >= a[1].turn ? b : a));
    if (this.roundOf(left[0]!) === round) return left;
    const place = this.pool.findIndex((song) => songKey(song) === key);
    const start = left.findIndex((song) => this.pool.indexOf(song) > place);
    return start > 0 ? [...left.slice(start), ...left.slice(0, start)] : left;
  }

  private choose(songs: readonly Track[]): Track {
    if (this.inOrder) return songs[0]!;
    const before = [...this.taken, ...this.tapped, ...this.plan].slice(-LONGEST_REST);
    const next = chooseNext(songs, {
      ...this.artists.after(before),
      before: before.map(({ profile }) => profile),
      turn: this.turnAfterPlan,
      random: this.random,
    });
    const last = before.at(-1);
    if (last?.profile && next.profile) this.chosenFor.set(songKey(next), songKey(last));
    return next;
  }
}
