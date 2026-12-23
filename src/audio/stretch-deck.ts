import { sourceAt, type Segment } from '../core/deck.ts';
import SignalsmithStretch, { type StretchNode } from './vendor/signalsmith-stretch.mjs';
import stretchUrl from './vendor/signalsmith-stretch.mjs?worker&url';

// Without it the library builds its worklet from its own source text, which can hang for ever in a
// minified build.
SignalsmithStretch.moduleUrl = stretchUrl;

const CREATE_TIMEOUT_MS = 10_000;
const CHUNK_S = 8;
/** Kept behind the playhead for the hold loop: eight bars at 40 BPM. */
const KEEP_PLAYED_S = 48;
const FREE_EVERY_S = 1;
/** Least warning a playing deck needs for a jump. */
const JUMP_LEAD_S = 0.2;

/** A part of the track that repeats, in seconds of the file. */
export interface Loop {
  readonly fromS: number;
  readonly toS: number;
}

interface Change extends Segment {
  readonly playing: boolean;
  readonly loop: Loop | null;
}

/**
 * Plays one track at any speed without changing its pitch, and frees the audio it has played. The
 * browser never stops a deck's processor, so reuse a deck instead of making another.
 */
export class StretchDeck {
  readonly output: AudioNode;
  private readonly ctx: BaseAudioContext;
  private readonly node: StretchNode;
  /** What the audio thread has been told, in time order. */
  private changes: Change[] = [];
  private held = { start: 0, end: 0 };
  /** Counts what the deck was given, so that a load that has been overtaken can stop. */
  private turn = 0;

  private constructor(ctx: BaseAudioContext, node: StretchNode) {
    this.ctx = ctx;
    this.node = node;
    this.output = node;
  }

  /**
   * Create decks after the context has been resumed: Safari delays all sound by a second otherwise.
   * A deck that fails stays silent for good, so `onFailure` has to replace it.
   */
  static async create(ctx: BaseAudioContext, onFailure: () => void): Promise<StretchDeck> {
    const node = await withTimeout(
      SignalsmithStretch(ctx, {
        numberOfInputs: 1, // never connected, but the processor throws without it
        numberOfOutputs: 1,
        outputChannelCount: [2],
      }),
    );
    node.onprocessorerror = onFailure;
    // The hop has to be a whole number of 128-frame blocks, or the beat wobbles. Without
    // splitComputation the pitch is slightly sharp.
    await node.configure({
      blockMs: 120,
      intervalMs: (1000 * 1408) / ctx.sampleRate,
      splitComputation: true,
    });
    const deck = new StretchDeck(ctx, node);
    await node.setUpdateInterval(FREE_EVERY_S, () => void deck.freePlayed());
    return deck;
  }

  /** Seconds of audio in memory. */
  get heldS(): number {
    return this.held.end - this.held.start;
  }

  /**
   * Copies the track over in chunks, so that played ones can be freed. Let go of `track` afterwards,
   * or it stays in memory twice. Rejects when another `load` or an `unload` overtakes it.
   */
  async load(track: AudioBuffer, chunkS = CHUNK_S): Promise<void> {
    // The processor counts samples, so another rate would play at the wrong speed and pitch.
    if (track.sampleRate !== this.ctx.sampleRate)
      throw new Error('Decode the track at the sample rate of the audio context.');
    const emptied = this.unload();
    const { turn } = this;
    await emptied;
    const chunkFrames = Math.round(chunkS * track.sampleRate);
    const channels = Array.from({ length: Math.min(2, track.numberOfChannels) }, (_, c) => c);
    for (let from = 0; ; from += chunkFrames) {
      if (turn !== this.turn) throw new Error('This deck was given something else to do.');
      if (from >= track.length) return;
      const chunk = channels.map((c) =>
        track.getChannelData(c).slice(from, Math.min(track.length, from + chunkFrames)),
      );
      this.held.end = await this.node.addBuffers(
        chunk,
        chunk.map(({ buffer }) => buffer),
      );
    }
  }

  /**
   * Starts, jumps or changes speed at `segment.atS`, and forgets anything queued for later than that.
   * Ask at least 0.2 s ahead, and leave a deck that is new or has just stopped 0.4 s of rest, or its
   * first beat comes out weak and late. The deck corrects its own latency.
   */
  play(segment: Segment, loop: Loop | null = null): Promise<void> {
    return this.change({ ...segment, playing: true, loop });
  }

  /** The second of the track heard at `timeS`, or 0 before anything was scheduled. */
  playheadAt(timeS: number): number {
    const change = this.changeAt(timeS);
    if (!change) return 0;
    if (!change.playing) return change.sourceS;
    const sourceS = sourceAt({ segments: [change] }, timeS);
    const { loop } = change;
    if (!loop || sourceS < loop.toS) return sourceS;
    return loop.fromS + ((sourceS - loop.fromS) % (loop.toS - loop.fromS));
  }

  /** Plays what `broken` should be playing by now, and everything it has queued. */
  async takeOver(broken: StretchDeck): Promise<void> {
    const atS = this.ctx.currentTime + JUMP_LEAD_S;
    const current = broken.changeAt(atS);
    const changes = broken.changes.filter((change) => change.atS > atS);
    if (current && current.atS <= atS)
      changes.unshift({ ...current, atS, sourceS: broken.playheadAt(atS) });
    await Promise.all(changes.map((change) => this.change(change)));
  }

  /** Frees the track of a player that has failed. It still remembers what it was told to play. */
  abandon(): void {
    this.output.disconnect();
    void this.node.dropBuffers();
  }

  /** Stops at once and frees the track. */
  async unload(): Promise<void> {
    this.turn++;
    const atS = this.ctx.currentTime;
    await this.change({ atS, sourceS: 0, rate: 1, playing: false, loop: null });
    this.changes = [];
    this.held = await this.node.dropBuffers();
  }

  private changeAt(timeS: number): Change | undefined {
    return this.changes.findLast(({ atS }) => atS <= timeS) ?? this.changes[0];
  }

  private async change(change: Change): Promise<void> {
    this.changes = [...this.changes.filter(({ atS }) => atS < change.atS), change];
    await this.node.schedule({
      output: change.atS,
      input: change.sourceS,
      rate: change.rate,
      active: change.playing,
      loopStart: change.loop?.fromS ?? 0,
      loopEnd: change.loop?.toS ?? 0,
    });
  }

  private async freePlayed(): Promise<void> {
    const playedS = this.playheadAt(this.ctx.currentTime) - KEEP_PLAYED_S;
    if (playedS > this.held.start + CHUNK_S) this.held = await this.node.dropBuffers(playedS);
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('The sound did not start. Close this page and open it again.')),
      CREATE_TIMEOUT_MS,
    );
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
